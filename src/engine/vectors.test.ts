import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,existsSync,mkdtempSync,readFileSync,rmSync,symlinkSync,truncateSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Graph} from './graph.js'
import {sample,record} from './fixture.js'
import {fingerprint,rebuild,reembed,vectorSearch,type EmbedPlugin} from './vectors.js'
import {Exact} from '../plugins/vectors/exact.js'

function fixture(t:TestContext){
  const dir=mkdtempSync(join(tmpdir(),'aske-vector-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const g=Graph.create(join(dir,'trial'),{...sample,fields:{group:'string'}})
  g.commit([
    {...record('one'),title:'alpha',summary:'base',text:'body',fields:{group:'A'}},
    {...record('two','Idea'),title:'alpha second',fields:{group:'B'}}
  ])
  const file=g.ingest('sample.txt',Buffer.from('alpha evidence'))
  return {dir,g,file}
}

function fixed(digest='a'.repeat(64)){
  const calls:{kind:string,texts:string[]}[]=[]
  const pin={plugin:'fixed',model:'fixture',digest:'sha256:'+digest,dimensions:3,input:'plain' as const,metric:'cos' as const}
  const plugin:EmbedPlugin={
    id:pin.plugin,pin,fingerprint:()=>fingerprint(pin),
    async embed(texts,kind,signal){
      signal.throwIfAborted()
      calls.push({kind,texts})
      return texts.map(t=>t.startsWith('beta')?Float32Array.of(0,1,0):Float32Array.of(1,0,0))
    }
  }
  return {plugin,calls}
}

test('model rows belong to a copied graph, namespaces and conditions apply before k, low similarity abstains',async t=>{
  const {g,dir,file}=fixture(t),{plugin,calls}=fixed()
  const before=g.head
  const first=await reembed(g,plugin)
  assert.equal(first.head,before+1)
  assert.equal(first.embedded,3)
  assert.equal(first.rows,3)
  assert.equal(first.path,'vectors/'+fingerprint(plugin.pin)+'.f32')
  assert.equal(first.bytes,readFileSync(join(g.dir,first.path)).length)
  assert.deepEqual(calls,[{kind:'document',texts:['alpha\nbase\nbody','alpha second','alpha evidence']}])
  assert.deepEqual(g.manifest.embedding,plugin.pin)
  const copy=join(dir,'copy')
  cpSync(g.dir,copy,{recursive:true})
  const index=await rebuild(Graph.open(copy))
  const query=Float32Array.of(1,0,0)
  assert.deepEqual((await index.search(query,{limit:1,fields:{group:'B'}})).map(h=>h.id),['two'])
  assert.deepEqual((await index.search(query,{type:'Datum'})).map(h=>h.id),['one'])
  assert.deepEqual((await index.search(query,{kind:'chunk',file:file.id})).map(h=>h.id),[g.chunks[0].id])
  assert.deepEqual(await index.search(Float32Array.of(1,2,0)),[])
  assert.deepEqual(await index.search(query,{kind:'chunk',file:'other'}),[])
  assert.equal(calls.length,1)
  const response=await vectorSearch(g,'alpha',plugin,{limit:1})
  assert.equal(response.ranker,'vector')
  assert.equal(response.hits[0].id,'one')
  assert.deepEqual(calls.at(-1),{kind:'query',texts:['alpha']})
})

test('only changed identities append, old handles reject stale queries and pin changes isolate tables',async t=>{
  const {g}=fixture(t),{plugin,calls}=fixed()
  const first=await reembed(g,plugin)
  const previous=readFileSync(join(g.dir,first.path))
  const old=await rebuild(g)
  const again=await reembed(g,plugin)
  assert.equal(again.head,first.head)
  assert.equal(again.embedded,0)
  g.commit([{kind:'record',id:'one',title:'beta'}])
  await assert.rejects(old.search(Float32Array.of(1,0,0)),/stale|changed/i)
  const unavailable=await vectorSearch(g,'beta',plugin)
  assert.equal(unavailable.ranker,'bm25')
  assert.match(unavailable.message??'',/reembed/i)
  assert.equal(calls.length,1)
  const changed=await reembed(g,plugin)
  assert.equal(changed.embedded,1)
  assert.equal(changed.rows,4)
  assert.deepEqual(calls.at(-1)?.texts,['beta\nbase\nbody'])
  assert.deepEqual(readFileSync(join(g.dir,first.path)).subarray(0,previous.length),previous)
  const indexed=await rebuild(g)
  assert.deepEqual((await indexed.search(Float32Array.of(0,1,0))).map(h=>h.id),['one'])
  const next=fixed('b'.repeat(64)).plugin
  await assert.rejects(vectorSearch(g,'alpha',next),/fingerprint|pin/i)
  const other=await reembed(g,next)
  assert.notEqual(other.path,first.path)
  assert.equal(other.embedded,3)
  cpSync(join(g.dir,first.path),join(g.dir,other.path))
  await assert.rejects(rebuild(g),/fingerprint|header/i)
})

test('torn last row is recoverable, checksum corruption is never silently trusted',async t=>{
  const {g}=fixture(t),{plugin}=fixed()
  const report=await reembed(g,plugin)
  const path=join(g.dir,report.path)
  const saved=readFileSync(path)
  truncateSync(path,saved.length-1)
  await assert.rejects(rebuild(g),/torn|truncat|incomplete/i)
  assert.equal((await reembed(g,plugin)).embedded,1)
  assert.deepEqual(readFileSync(path),saved)
  saved[saved.length-35]^=1
  writeFileSync(path,saved)
  await assert.rejects(rebuild(g),/checksum|corrupt/i)
  await assert.rejects(reembed(g,plugin),/checksum|corrupt/i)
  await assert.rejects(vectorSearch(g,'alpha',plugin),/checksum|corrupt/i)
})

test('absence of model or graph-owned vectors reports a BM25 fallback without new document calls',async t=>{
  const {g}=fixture(t),{plugin,calls}=fixed()
  const noPin=await vectorSearch(g,'alpha')
  assert.equal(noPin.ranker,'bm25')
  assert.match(noPin.message??'',/BM25/i)
  await reembed(g,plugin)
  const offline={...plugin,async embed(){throw Error('offline')}}
  const unavailable=await vectorSearch(g,'alpha',offline)
  assert.equal(unavailable.ranker,'bm25')
  assert.equal(unavailable.hits.length,2)
  assert.match(unavailable.message??'',/offline/i)
  rmSync(join(g.dir,'vectors'),{recursive:true})
  const missing=await vectorSearch(g,'alpha',plugin)
  assert.equal(missing.ranker,'bm25')
  assert.match(missing.message??'',/BM25/i)
  assert.equal(calls.length,1)
})

test('bad plugins, races and symlinks cannot publish or mix vector rows',async t=>{
  const {g,dir}=fixture(t),{plugin}=fixed()
  const head=g.head
  await assert.rejects(reembed(g,{...plugin,id:'unregistered'}))
  await assert.rejects(reembed(g,{...plugin,fingerprint:()=>''}))
  await assert.rejects(reembed(g,{...plugin,async embed(){return []}}))
  await assert.rejects(reembed(g,{...plugin,async embed(texts){return texts.map(()=>Float32Array.of(1,0))}}))
  await assert.rejects(reembed(g,{...plugin,async embed(texts){return texts.map(()=>Float32Array.of(NaN,1,0))}}))
  assert.equal(g.head,head)
  assert.equal(g.manifest.embedding,undefined)
  const stale=Graph.open(g.dir)
  g.commit([record('new')])
  await assert.rejects(reembed(stale,plugin),/stale/i)
  assert.equal(existsSync(join(g.dir,'vectors')),false)
  symlinkSync(dir,join(g.dir,'vectors'))
  await assert.rejects(reembed(g,plugin),/symlink/i)
})

test('host registration is explicit, and cancelled or changing builds cannot publish',async t=>{
  const {g}=fixture(t),{plugin}=fixed()
  await assert.rejects(reembed(g,plugin,new Exact(),AbortSignal.abort()))
  await assert.rejects(reembed(g,{...plugin,async embed(...args){
    g.commit([record('interleaved')])
    return plugin.embed(...args)
  }}),/changed|stale/i)
  assert.equal(g.manifest.embedding,undefined)
  const store=new Exact()
  await reembed(g,plugin,{id:'registered',build:store.build.bind(store),search:store.search.bind(store)})
  await assert.rejects(rebuild(g),/registered/)
  const index=await rebuild(g,{id:'registered',build:store.build.bind(store),search:store.search.bind(store)})
  assert.ok((await index.search(Float32Array.of(1,0,0))).length)
})

test('hybrid evidence uses existing vectors, respects file and byte limits and detects stale handles',async t=>{
  const {g,file}=fixture(t),{plugin,calls}=fixed()
  g.ingest('extra.txt',Buffer.from('alpha elsewhere'))
  await reembed(g,plugin)
  const index=await rebuild(g)
  const vector=Float32Array.of(1,0,0)
  const packet=await index.evidence('alpha',vector,{file:file.id,bytes:256})
  assert.equal(calls.length,1)
  assert.deepEqual(packet.items,[{id:file.id,page:1,start:0,end:14,text:'alpha evidence'}])
  assert.ok(Buffer.byteLength(JSON.stringify(packet))<=256)
  assert.deepEqual((await index.evidence('alpha',vector,{bytes:18})).items,[])
  await assert.rejects(index.evidence('alpha',vector,{bytes:1}))
  g.commit([record('other')])
  await assert.rejects(index.evidence('alpha',vector),/stale|changed/i)
})
