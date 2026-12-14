import {packEvidence,type EvidenceOptions} from './evidence.js'
import {createHash} from 'node:crypto'
import {closeSync,fsyncSync,ftruncateSync,openSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import {Exact,magnitude} from '../plugins/vectors/exact.js'
import type {Graph} from './graph.js'
import {atomic,safe} from './log.js'
import {canonical,embedding,sha,symbol,type Embedding} from './model.js'
import type {Score,SearchHit,SearchOptions} from './retrieval.js'

export interface EmbedPlugin {
  readonly id:string
  readonly pin:Embedding
  fingerprint():string
  embed(texts:string[],kind:'document'|'query',signal:AbortSignal):Promise<Float32Array[]>
}
export interface VectorPlugin {
  readonly id:string
  build(ids:string[],vectors:Float32Array[]):Promise<void>
  search(query:Float32Array,k:number,filter?:(id:string)=>boolean):Promise<Score[]>
}
export type VectorOptions=SearchOptions & {floor?:number}
export type VectorResult={ranker:'vector'|'bm25',hits:SearchHit[],message?:string}

export const fingerprint=(pin:Embedding)=>sha(canonical(embedding.parse(pin)))
const freshSignal=()=>new AbortController().signal
class Unavailable extends Error {}

function checkPlugin(plugin:EmbedPlugin,pin:Embedding){
  if(plugin.id!==pin.plugin||fingerprint(plugin.pin)!==fingerprint(pin)||plugin.fingerprint()!==fingerprint(pin))
    throw Error('Embedding plugin does not match the pinned fingerprint')
}

type Document={id:string,key:string,text:string}
function documents(g:Graph):Document[]{
  const row=(kind:string,id:string,version:number,text:string)=>({
    id,text,key:sha(canonical([kind,id,version,sha(text)]))
  })
  const result=g.records.map(r=>row('record',r.id,r.version,[r.title,r.summary,r.text].filter(Boolean).join('\n')))
  for(const c of g.chunks)result.push(row('chunk',c.id,1,c.text))
  return result
}

// One file per fingerprint. Fixed-width rows are [32-byte identity, LE f32
// payload, 32-byte chain digest]. Earlier revisions survive for historical reads.
const checksum=(previous:Buffer,payload:Buffer)=>createHash('sha256').update(previous).update(payload).digest()
function table(g:Graph,pin:Embedding,docs:Document[],repair=false){
  const hash=fingerprint(pin),path='vectors/'+hash+'.f32',file=join(g.dir,path)
  const header=Buffer.from('aske-f32/1 '+hash+'\n')
  const stride=64+4*pin.dimensions
  safe(g.dir)
  safe(join(g.dir,'vectors'))
  const present=safe(file)
  const raw=present?readFileSync(file):header
  if(!raw.subarray(0,header.length).equals(header))throw Error('Vector header or fingerprint mismatch')
  const count=Math.floor((raw.length-header.length)/stride)
  const valid=header.length+count*stride
  if(valid!==raw.length&&!repair)throw Error('Incomplete vector row. Run reembed to recover the tail.')
  const wanted=new Set(docs.map(d=>d.key)),values=new Map<string,Float32Array>()
  let tail=Buffer.from(hash,'hex')
  for(let start=header.length;start<valid;start+=stride){
    const end=start+stride-32
    const digest=checksum(tail,raw.subarray(start,end))
    if(!digest.equals(raw.subarray(end,end+32)))throw Error('Vector row checksum mismatch')
    tail=digest
    const key=raw.toString('hex',start,start+32)
    if(!wanted.has(key))continue
    const vector=new Float32Array(pin.dimensions)
    for(let j=0;j<vector.length;j++)vector[j]=raw.readFloatLE(start+32+4*j)
    magnitude(vector)
    values.set(key,vector)
  }
  return {hash,path,file,header,stride,count,valid,tail,values,size:present?.size}
}
type Table=ReturnType<typeof table>

function encode(t:Table,missing:Document[],vectors:Float32Array[]){
  if(missing.length!==vectors.length)throw Error('Unexpected number of embeddings')
  const data=Buffer.alloc(missing.length*t.stride)
  let previous=t.tail
  for(const [i,{key}] of missing.entries()){
    const v=vectors[i],start=i*t.stride,end=start+t.stride-32
    magnitude(v,(t.stride-64)/4)
    data.write(key,start,32,'hex')
    for(let j=0;j<v.length;j++)data.writeFloatLE(v[j],start+32+4*j)
    previous=checksum(previous,data.subarray(start,end))
    previous.copy(data,end)
    t.values.set(key,v)
  }
  return data
}

function publish(g:Graph,t:Table,data:Buffer){
  safe(join(g.dir,'vectors'))
  if(safe(t.file)?.size!==t.size)throw Error('Vector table changed during embedding')
  if(t.size===undefined){
    atomic(g.dir,t.path,Buffer.concat([t.header,data]),true)
    return
  }
  if(!data.length&&t.valid===t.size)return
  const fd=openSync(t.file,'a')
  try{
    // Only a partial final row may be discarded. Every full checksum has
    // already been checked, and replacement vectors are ready to append.
    if(t.valid<t.size)ftruncateSync(fd,t.valid)
    writeFileSync(fd,data)
    fsyncSync(fd)
  }finally{closeSync(fd)}
}

function unchanged(g:Graph,head:number){
  if(g.head!==head)throw Error('Graph changed since indexing')
}

/** The host supplies concrete plugins. Manifest identifiers never load code. */
export async function reembed(g:Graph,plugin:EmbedPlugin,store:VectorPlugin=new Exact(),signal=freshSignal()){
  signal.throwIfAborted()
  const head=g.head,pin=embedding.parse(plugin.pin),storeId=symbol.parse(store.id)
  checkPlugin(plugin,pin)
  const docs=documents(g),t=table(g,pin,docs,true)
  const missing=docs.filter(d=>!t.values.has(d.key))
  const vectors=missing.length?await plugin.embed(missing.map(d=>d.text),'document',signal):[]
  signal.throwIfAborted()
  const data=encode(t,missing,vectors)
  await store.build(docs.map(d=>d.id),docs.map(d=>t.values.get(d.key)!))
  signal.throwIfAborted()
  checkPlugin(plugin,pin)
  unchanged(g,head)
  // Never hold a writer lock during inference. Publish durable rows before
  // switching the manifest, so failed inference leaves its old pin usable.
  g.withWriter(()=>publish(g,t,data))
  if(!g.manifest.embedding||fingerprint(g.manifest.embedding)!==t.hash||g.manifest.vectorStore.plugin!==storeId)
    g.configureEmbedding(pin,storeId)
  return {head:g.head,fingerprint:t.hash,path:t.path,embedded:missing.length,rows:t.count+missing.length,
    bytes:t.valid+data.length}
}

/** Rebuild an in-memory index from graph-owned vectors with no embedding calls. */
export async function rebuild(g:Graph,store:VectorPlugin=new Exact()){
  const head=g.head,pin=g.manifest.embedding
  if(!pin)throw new Unavailable('No embedding is pinned. Run reembed.')
  if(store.id!==g.manifest.vectorStore.plugin)
    throw Error('Unregistered vector store '+g.manifest.vectorStore.plugin)
  const docs=documents(g),t=table(g,pin,docs)
  if(t.size===undefined||t.values.size!==docs.length)
    throw new Unavailable('Vectors are missing or out of date. Run reembed.')
  await store.build(docs.map(d=>d.id),docs.map(d=>t.values.get(d.key)!))
  unchanged(g,head)
  return {
    async evidence(text:string,query:Float32Array,options?:EvidenceOptions){
      unchanged(g,head)
      magnitude(query,pin.dimensions)
      const result=await packEvidence(g,store,text,query,options)
      unchanged(g,head)
      return result
    },
    async search(query:Float32Array,options:VectorOptions={}):Promise<SearchHit[]>{
      unchanged(g,head)
      magnitude(query,pin.dimensions)
      const {floor=.55,...filters}=options
      z.number().positive().max(1).parse(floor)
      const limit=filters.limit??g.manifest.retrieval.k
      const settings={...filters,limit,neighbors:filters.neighbors??g.manifest.retrieval.neighbors}
      const ranked=await store.search(query,limit,g.index.matches(settings))
      unchanged(g,head)
      return g.index.hits(ranked.filter(h=>h.score>=floor),settings)
    }
  }
}

/** Convenience for one CLI query. Reuse rebuild().search for batched vectors. */
export async function vectorSearch(g:Graph,text:string,plugin?:EmbedPlugin,options:VectorOptions={},
  store:VectorPlugin=new Exact(),signal=freshSignal()):Promise<VectorResult>{
  signal.throwIfAborted()
  const {floor,...filters}=options
  const fallback=(message:string):VectorResult=>({ranker:'bm25',message:message+' Using BM25.',hits:g.search(text,filters)})
  const pin=g.manifest.embedding
  if(!pin)return fallback('No embedding is pinned. Run reembed.')
  if(!plugin)return fallback('Embedding plugin '+pin.plugin+' is unavailable.')
  checkPlugin(plugin,pin)
  let index
  try{index=await rebuild(g,store)}catch(error){
    if(error instanceof Unavailable)return fallback(error.message)
    throw error
  }
  let result:Float32Array[]
  try{result=await plugin.embed([text],'query',signal)}catch(error){
    signal.throwIfAborted()
    return fallback('Embedding unavailable: '+(error instanceof Error?error.message:'unknown error'))
  }
  signal.throwIfAborted()
  checkPlugin(plugin,pin)
  if(result.length!==1)throw Error('Expected one query vector')
  return {ranker:'vector',hits:await index.search(result[0],options)}
}
