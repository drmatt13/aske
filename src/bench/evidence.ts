import {packEvidence,type Passage} from '../engine/evidence.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Exact,Graph,preset,type Chunk} from '../index.js'

type Query={id:string|null,text:string}

export function b2r({files}:{files:{id:string,bytes:Buffer}[]},format:'pdf'|'text'='pdf'){
  const root=mkdtempSync(join(tmpdir(),'aske-evidence-'))
  const g=Graph.create(join(root,'archive'),preset('case','archive'))
  const source=new Map<string,string>(),names=new Map<string,string>()
  const documents=files.map(({id,bytes})=>{
    const f=g.ingest(id+'.'+format,bytes,{format,synthetic:true})
    source.set(id,f.id)
    names.set(f.id,id)
    return {id,pages:g.pages(f)}
  })
  const span=({file,page,start,end,text}:Chunk):Passage=>({id:names.get(file)!,page,start,end,text})
  const key=(s:Passage)=>[s.id,s.page,s.start,s.end].join('/')
  const bySpan=new Map(g.chunks.map(c=>[key(span(c)),c.id]))
  const vectors=new Exact()
  const scope=(id:string|null)=>({kind:'chunk' as const,file:id?source.get(id):undefined})
  return {
    documents,chunks:g.chunks.map(span),
    pack({id,text}:Query){
      const seeds=g.index.search(text,scope(id))
      const packet=g.pack(seeds.map(h=>h.id))
      return {...packet,items:packet.items.map(c=>{
        if(c.kind!=='chunk')throw Error('Wrong namespace')
        return span(c)
      })}
    },
    async prepare(passages:Passage[],rows:Float32Array[]){
      await vectors.build(passages.map(p=>bySpan.get(key(p))!),rows)
    },
    async packCandidate({id,text,vector}:Query&{vector:Float32Array}){
      return packEvidence(g,vectors,text,vector,{file:scope(id).file},file=>names.get(file)!)
    },
    close:()=>rmSync(root,{recursive:true,force:true})
  }
}
