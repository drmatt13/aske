import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Graph} from '../engine/graph.js'
import {record,link,sample} from '../engine/fixture.js'
import {sha} from '../engine/codec.js'
import {controls,workload} from './protocol.js'
import {reader} from './acceptance.js'
import {readTask} from './reader.js'
import {flat,lexical,paired} from './controls.js'

type Fact=ReturnType<typeof workload>[number]['facts'][number]
type Embed=(texts:string[])=>Promise<{vectors:number[][],tokens:number,batches:number}>
type Ask=Parameters<typeof readTask>[3]
const methods=['files','tool','sdk','chunks',...controls] as const
type Method=typeof methods[number]
const now=()=>performance.now()
const size=(s:string)=>Buffer.byteLength(s)
const key=/^item-[a-f0-9]{12}$/
const body=(f:Fact)=>['# '+f.id,'Code = '+f.code,'Next = '+(f.next??'none')].join('\n')

// Mix all chains before indexing. Every representation receives the same
// public triples. No record title or link label gives away a neighbor's code.
async function prepare(root:string,rows:Fact[],embed:Embed){
  const facts=[...rows].sort((a,b)=>a.id<b.id?-1:1)
  const start=now()
  const g=Graph.create(join(root,'graph'),sample)
  const records=facts.map(f=>{
    const file=g.ingest(f.id+'.md',Buffer.from(body(f)),{synthetic:true})
    return {...record(f.id),text:body(f),sources:[g.line(file.id,1,3)],
      basis:[file.id,...f.next?[f.next]:[]].map(id=>({id,version:1}))}
  })
  g.commit([...records,...facts.flatMap(f=>f.next?[link(f.id,f.next)]:[])])
  assert.equal(g.chunks.length,rows.length)
  void g.index
  const graphMs=now()-start

  const jsonStart=now()
  const path=join(root,'keyed.json')
  writeFileSync(path,JSON.stringify(Object.fromEntries(facts.map(f=>[f.id,{...f,next:f.next??null}]))))
  const keyed=JSON.parse(readFileSync(path,'utf8')) as Record<string,Fact>
  const keyedMs=now()-jsonStart

  const noteStart=now(),dir=join(root,'notes')
  mkdirSync(dir)
  for(const f of facts)writeFileSync(join(dir,f.id+'.md'),body(f))
  const notes=readdirSync(dir).sort().map(name=>readFileSync(join(dir,name),'utf8'))
  const ids=notes.map(n=>n.split('\n',1)[0].slice(2))
  const noteMs=now()-noteStart
  const bmStart=now(),bm=lexical(notes),bmMs=now()-bmStart
  const flatStart=now(),index=await embed(notes)
  assert.equal(index.vectors.length,notes.length)
  const cosine=flat(index.vectors),flatMs=now()-flatStart
  return {g,keyed,notes,ids,bm,cosine,embed,
    setup:{graphMs,keyedMs,noteMs,bmMs,flatMs,documents:notes.length,
      indexInputs:index.vectors.length,indexTokens:index.tokens,indexBatches:index.batches}}
}

type Corpus=Awaited<ReturnType<typeof prepare>>
function successor(markdown:string){
  const field=markdown.match(/^links: (.+)$/m)
  assert.ok(field,'Record frontmatter is missing its outgoing links')
  const links=JSON.parse(field[1]) as {type:string,status:string,to:string}[]
  return links.find(l=>l.type==='USES'&&l.status==='active')?.to
}

// Only the starting ID and question cross this interface. Each next key must
// come from an actual file, incident link, note, or keyed row already read.
async function packet(c:Corpus,arm:Method,start:string,question:string){
  const opened:{id:string,bytes:number,sha256:string}[]=[],excerpts:string[]=[],ids:string[]=[]
  let lookupMs=0,vectorInputs=0,vectorTokens=0,vectorBatches=0
  const read=(id:string)=>{
    assert.ok(key.test(id)&&opened.length<4)
    const raw=readFileSync(join(c.g.dir,'records','Datum',id+'.md'),'utf8')
    opened.push({id,bytes:size(raw),sha256:sha(raw)})
    return raw
  }
  // Verbatim authored body only. Repeating frontmatter and rendered
  // evidence on every turn can exhaust the cumulative reader allowance.
  const open=(id:string)=>{
    const before=now()
    const raw=read(id)
    const excerpt=raw.match(/\n<!-- body -->\n([\s\S]*?)\n<!-- generated -->\n/)
    assert.ok(excerpt,'Record is missing its authored body')
    excerpts.push(excerpt[1])
    ids.push(id)
    lookupMs+=now()-before
    return excerpt[1]
  }
  const before=now()
  const bytes=reader.ceiling-size([question,reader.instruction,'',''].join('\n'))-128-reader.reply
  const parts:string[]=[]
  let initial=''
  if(arm==='tool')initial=start
  else if(arm==='chunks'){
    const hits=c.g.search(question,{kind:'chunk',neighbors:false})
    ids.push(...hits.map(h=>h.id))
    initial=JSON.stringify(c.g.pack(ids,{bytes,neighbors:false}))
  }else if(arm!=='none'){
    let current:string|undefined=start
    while(current&&ids.length<4&&!ids.includes(current)){
      const id:string=current
      assert.ok(key.test(id))
      if(arm==='files'){
        const markdown=read(id)
        parts.push(markdown)
        current=successor(markdown)
      }else if(arm==='sdk'){
        current=c.g.incident(id).find(l=>l.from===id&&l.type==='USES'&&l.status==='active')?.to
      }else if(arm==='keyed'){
        const item:Fact|undefined=c.keyed[id]
        if(!item)break
        parts.push(JSON.stringify(item))
        current=item.next
      }else{
        // The ID is already known, so both control indexes may use an exact
        // metadata constraint. Every semantic query is still billed.
        let index:number|undefined
        if(arm==='markdown')index=c.bm(id).find(i=>c.ids[i]===id)
        else{
          const q=await c.embed([id])
          assert.equal(q.vectors.length,1)
          vectorInputs++
          vectorBatches+=q.batches
          vectorTokens+=q.tokens
          index=c.cosine(q.vectors[0],-1,i=>c.ids[i]===id)[0]
        }
        if(index===undefined)break
        const note=c.notes[index]
        parts.push(note)
        current=note.match(/^Next = (item-[a-f0-9]{12})$/m)?.[1]
      }
      ids.push(id)
    }
    if(arm==='sdk')initial=JSON.stringify(c.g.pack(ids,{bytes,neighbors:false}))
    else if(arm==='keyed')initial='['+parts.join(',')+']'
    else initial=parts.join('\n\n')
  }
  lookupMs+=now()-before
  assert.ok(size(initial)<=bytes)
  return {initial,open:arm==='tool'?open:undefined,
    receipt:()=>({opened,excerpts,ids,lookupMs,vectorInputs,vectorTokens,vectorBatches})}
}

async function trial(c:Corpus,arm:Method,start:string,question:string,task:number,gold:string[],ask:Ask){
  const evidence=await packet(c,arm,start,question)
  const prompts:{bytes:number,sha256:string}[]=[]
  const observed=await readTask(question,gold,evidence.initial,async(prompt,limit)=>{
    assert.equal(limit,reader.reply)
    prompts.push({bytes:size(prompt),sha256:sha(prompt)})
    const response=await ask(prompt,limit)
    assert.ok(Number.isSafeInteger(response.input)&&response.input>=0)
    assert.ok(Number.isSafeInteger(response.generated)&&response.generated>=0&&response.generated<=limit)
    return response
  },evidence.open)
  return {task,arm,start,question,hops:gold.length-1,initial:evidence.initial,prompts,
    ...evidence.receipt(),...observed}
}

type Trial=Awaited<ReturnType<typeof trial>>
function summarize(trials:Trial[]){
  const files=trials.filter(t=>t.arm==='files')
  return Object.fromEntries(methods.map(arm=>{
    const rows=trials.filter(t=>t.arm===arm)
    const sum=(field:(r:Trial)=>number)=>rows.reduce((s,r)=>s+field(r),0)
    const interval=(key:'complete'|'correct')=>paired(files.map(t=>+t[key]),rows.map(t=>+t[key]))
    return [arm,{tasks:rows.length,complete:sum(r=>+r.complete),correct:sum(r=>+r.correct),
      calls:sum(r=>r.calls),input:sum(r=>r.input),generated:sum(r=>r.generated),
      tokens:sum(r=>r.input+r.generated),evidenceBytes:sum(r=>r.bytes),
      promptBytes:sum(r=>r.prompts.reduce((s,p)=>s+p.bytes,0)),
      opens:sum(r=>r.opened.length),openedBytes:sum(r=>r.opened.reduce((s,o)=>s+o.bytes,0)),
      vectorInputs:sum(r=>r.vectorInputs),vectorTokens:sum(r=>r.vectorTokens),vectorBatches:sum(r=>r.vectorBatches),
      lookupMs:sum(r=>r.lookupMs),readerMsIncludingTool:sum(r=>r.ms),
      filesMinusArmCI:{complete:interval('complete'),correct:interval('correct')}}]
  }))
}

export async function walking(root:string,seed:string,embed:Embed,ask:Ask,onTrial?:(r:Trial)=>void){
  const dir=mkdtempSync(join(root,'walking-'))
  try{
    const tasks=workload(seed)
    const corpus=await prepare(dir,tasks.flatMap(t=>t.facts),embed)
    const trials:Trial[]=[]
    for(const [i,task] of tasks.entries())for(const arm of methods){
      const result=await trial(corpus,arm,task.chain[0],task.question,i,task.facts.map(f=>f.code),ask)
      trials.push(result)
      onTrial?.(result)
    }
    return {setup:corpus.setup,summary:summarize(trials),trials}
  }finally{rmSync(dir,{recursive:true,force:true})}
}
