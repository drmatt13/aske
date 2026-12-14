import {z} from 'zod'
import type {Graph} from './graph.js'
import type {VectorPlugin} from './vectors.js'

export type Passage={id:string,page:number,start:number,end:number,text:string}
export type EvidenceOptions={file?:string,bytes?:number}

/** File ID, one-based page and exact half-open byte spans. Never trim a span. */
export async function packEvidence(g:Graph,vectors:VectorPlugin,text:string,vector:Float32Array,
  {file,bytes=8192}:EvidenceOptions={},alias:(id:string)=>string=id=>id){
  z.int().min(Buffer.byteLength('{"items":[]}')).parse(bytes)
  const filter={kind:'chunk' as const,file}
  const seeds=g.index.search(text,filter)
  const k=g.manifest.retrieval.k
  const scoped=!!filter.file&&seeds.length>0
  const scores=await vectors.search(vector,scoped?Math.max(1,g.chunks.length):k,g.index.matches(filter))
  const mean=scores.reduce((s,h)=>s+h.score,0)/scores.length
  const ranked=scoped?scores.filter(h=>h.score>Math.max(mean,0)):scores.filter(h=>h.score>=.55)
  const hits=g.index.hits(ranked,{...filter,limit:k})
  const order=new Set<string>()
  // Lexical evidence and its context have priority. Within a lexically
  // matched file, rank additional context against the local mean.
  for(const group of [seeds,hits]){
    for(const h of group)order.add(h.id)
    for(const h of group)if(h.kind==='chunk')for(const id of h.neighbors)order.add(id)
  }
  const items:Passage[]=[]
  for(const item of g.index.hits([...order].map(id=>({id,score:1})),{...filter,limit:Math.max(1,order.size)})){
    if(item.kind!=='chunk')throw Error('Wrong namespace')
    const {page,start,end,text}=item
    const part={id:alias(item.file),page,start,end,text}
    if(Buffer.byteLength(JSON.stringify({items:[...items,part]}))<=bytes)items.push(part)
  }
  return {items}
}
