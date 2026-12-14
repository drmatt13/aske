import {z} from 'zod'
import {canonical,sha} from './codec.js'
import {active,type RecordRow} from './model.js'
import type {Chunk,Locator} from './sources.js'

const searchSchema=z.strictObject({
  kind:z.enum(['record','chunk']).default('record'),
  status:z.enum(['active','proposed','retired','superseded']).default('active'),
  limit:z.int().positive().default(3),neighbors:z.boolean().default(true),
  file:z.string().min(1).optional(),type:z.string().min(1).optional(),
  fields:z.record(z.string(),z.union([z.string(),z.number(),z.boolean()])).optional()
}).refine(o=>o.kind==='record'||(!o.type&&!o.fields&&o.status==='active'),'Record filters do not apply to chunks')

const contextSchema=z.strictObject({
  bytes:z.int().positive().default(8192),neighbors:z.boolean().default(true),
  continuation:z.string().regex(/^[1-9]\d*\.[a-f0-9]{64}$/).optional()
})

export type SearchOptions=z.input<typeof searchSchema>
export type ContextOptions=z.input<typeof contextSchema>
export type Score={id:string,score:number}
export type ChunkHit=Chunk & {score:number,neighbors:string[],records:string[]}
export type RecordHit=RecordRow & {score:number}
export type SearchHit=RecordHit|ChunkHit
type Item=RecordRow|Chunk
type Settings=z.output<typeof searchSchema>
type Match=(item:Item)=>boolean
const words=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu)??[]

function filter({kind,status,file,type,fields}:Settings):Match {
  const pairs=Object.entries(fields??{})
  return item=>{
    if(item.kind!==kind)return false
    if(item.kind==='chunk')return !file||item.file===file
    return item.status===status&&(status!=='active'||active(item))&&(!type||item.type===type)&&
      (!file||item.sources.some(s=>s.file===file))&&
      pairs.every(([k,v])=>Object.hasOwn(item.fields,k)&&item.fields[k]===v)
  }
}

function overlaps(s:Locator,c:Chunk){
  if(s.file!==c.file)return false
  switch(s.kind){
    case 'page':return s.start<=c.page&&c.page<=s.end
    case 'line':return c.page===1&&s.byteStart<c.end&&s.byteEnd>c.start
    case 'span':return s.page===c.page&&s.start<c.end&&s.end>c.start
    default:return false // Time and region require an alignment extractor.
  }
}

// Separate term statistics for each namespace and lifecycle state. Postings
// are flat [row, count] pairs so selective lookups only visit matching rows.
class Corpus {
  private readonly rows:Item[]=[]
  private readonly lengths:number[]=[]
  private readonly postings=new Map<string,number[]>()
  private size=0

  add(row:Item) {
    const text=row.kind==='chunk'?row.text:[row.title,row.summary,row.text].join('\n')
    const tokens=words(text)
    const counts=new Map<string,number>()
    for(const word of tokens)counts.set(word,(counts.get(word)??0)+1)
    for(const [word,n] of counts){
      let list=this.postings.get(word)
      if(!list)this.postings.set(word,list=[])
      list.push(this.rows.length,n)
    }
    this.rows.push(row)
    this.lengths.push(tokens.length)
    this.size+=tokens.length
  }

  rank(query:string,matches:Match):Score[] {
    const n=this.rows.length,mean=this.size/n||1
    const scores=new Map<number,number>()
    for(const word of new Set(words(query))){
      const list=this.postings.get(word)
      if(!list)continue
      const df=list.length/2,idf=Math.log(1+(n-df+.5)/(df+.5))
      for(let i=0;i<list.length;i+=2){
        const index=list[i],tf=list[i+1]
        if(!matches(this.rows[index]))continue
        const norm=1.2*(.25+.75*this.lengths[index]/mean)
        scores.set(index,(scores.get(index)??0)+idf*tf*2.2/(tf+norm))
      }
    }
    return [...scores].map(([i,score])=>({id:this.rows[i].id,score}))
      .sort((a,b)=>b.score-a.score||(a.id<b.id?-1:a.id>b.id?1:0))
  }
}

export class Catalog {
  private readonly items=new Map<string,Item>()
  private readonly byFile=new Map<string,Map<number,Chunk>>()
  private readonly citations=new Map<string,RecordRow[]>()
  private readonly corpora=new Map<string,Corpus>()

  constructor(records:readonly RecordRow[],chunks:readonly Chunk[]) {
    const add=(row:Item,key:string)=>{
      if(this.items.has(row.id))throw Error('Duplicate catalog ID '+row.id)
      this.items.set(row.id,row)
      let corpus=this.corpora.get(key)
      if(!corpus)this.corpora.set(key,corpus=new Corpus())
      corpus.add(row)
    }
    for(const r of records){
      add(r,r.status)
      if(active(r))for(const id of new Set(r.sources.map(s=>s.file))){
        let list=this.citations.get(id)
        if(!list)this.citations.set(id,list=[])
        list.push(r)
      }
    }
    for(const c of chunks){
      add(c,'chunk')
      let map=this.byFile.get(c.file)
      if(!map)this.byFile.set(c.file,map=new Map())
      map.set(c.ordinal,c)
    }
  }

  private adjacent(c:Chunk):Chunk[]{
    const map=this.byFile.get(c.file)!
    return [map.get(c.ordinal-1),map.get(c.ordinal+1)].filter((x):x is Chunk=>!!x)
  }

  matches(options:SearchOptions={}){
    const matches=filter(searchSchema.parse(options))
    return (id:string)=>{
      const item=this.items.get(id)
      return !!item&&matches(item)
    }
  }

  lexical(query:string,options:SearchOptions={}):Score[]{
    const o=searchSchema.parse(options)
    const corpus=this.corpora.get(o.kind==='chunk'?'chunk':o.status)
    return corpus?.rank(z.string().parse(query),filter(o)).slice(0,o.limit)??[]
  }

  /** Apply the same visibility and metadata filters to any ranked candidate list. */
  hits(ranked:readonly Score[],options:SearchOptions={}):SearchHit[]{
    const o=searchSchema.parse(options),matches=filter(o)
    const hits:SearchHit[]=[],seen=new Set<string>()
    for(const {id,score} of ranked){
      const row=this.items.get(id)
      if(!row||seen.has(id)||!matches(row))continue
      if(!Number.isFinite(score))throw Error('Invalid search score')
      seen.add(id)
      if(row.kind==='record')hits.push({...structuredClone(row),score})
      else {
        const records=(this.citations.get(row.file)??[]).filter(r=>r.sources.some(s=>overlaps(s,row))).map(r=>r.id).sort()
        const neighbors=o.neighbors?this.adjacent(row).map(c=>c.id):[]
        hits.push({...row,score,records,neighbors})
      }
      if(hits.length===o.limit)break
    }
    return hits
  }

  search(query:string,options:SearchOptions & {kind:'chunk'}):ChunkHit[]
  search(query:string,options?:SearchOptions & {kind?:'record'}):RecordHit[]
  search(query:string,options?:SearchOptions):SearchHit[]
  search(query:string,options:SearchOptions={}):SearchHit[]{
    return this.hits(this.lexical(query,options),options)
  }

  context(ids:readonly string[],options:ContextOptions={}):{items:Item[],continuation?:string}{
    const {bytes,neighbors,continuation}=contextSchema.parse(options)
    const items=new Set<Item>()
    for(const id of ids){
      const row=this.items.get(id)
      if(!row)throw Error('Unavailable context item '+id)
      items.add(row)
    }
    // Keep all requested seeds ahead of neighbors, which can cross a
    // page boundary but never a file boundary. Expand exactly once.
    if(neighbors)for(const item of [...items]){
      if(item.kind==='chunk')for(const other of this.adjacent(item))items.add(other)
    }
    const ordered=[...items]
    const cursor=(i:number)=>i+'.'+sha(canonical([i,neighbors,ordered]))
    const start=continuation?Number(continuation.split('.')[0]):0
    if(continuation&&(start>=ordered.length||cursor(start)!==continuation))throw Error('Stale continuation')
    let used=Buffer.byteLength('{"items":[]}'),end=start
    if(used>bytes)throw Error('Insufficient context budget')
    for(let i=start;i<ordered.length;i++){
      used+=Number(i>start)+Buffer.byteLength(JSON.stringify(ordered[i]))
      if(used>bytes)break
      // The last item removes the cursor, so even an oversized prefix
      // with a cursor may fit when its short final item is appended.
      const extra=i+1===ordered.length?0:Buffer.byteLength(',"continuation":""')+String(i+1).length+65
      if(used+extra<=bytes)end=i+1
    }
    if(end===start&&start<ordered.length)throw Error('Insufficient context budget for next item')
    const page={items:structuredClone(ordered.slice(start,end))}
    return end===ordered.length?page:{...page,continuation:cursor(end)}
  }
}
