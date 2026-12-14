import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {Graph} from '../engine/graph.js'
import {sample} from '../engine/fixture.js'
import {recordPath} from '../engine/markdown.js'
import {sha} from '../engine/codec.js'
import {controls,scale} from './protocol.js'
import {measure,storageControl} from './scale.js'
import {vectorize} from './controls.js'

type Arm=typeof controls[number]
type Trial=ReturnType<typeof scale>
const now=()=>performance.now()

function footprint(dir:string){
  let bytes=0,recordBytes=0,recordFiles=0,files=0,allocatedBytes=0
  for(const path of readdirSync(dir,{recursive:true,encoding:'utf8'})){
    const info=statSync(join(dir,path))
    if(!info.isFile())continue
    files++
    bytes+=info.size
    allocatedBytes+=info.blocks*512
    if(path.endsWith('.md')){recordFiles++;recordBytes+=info.size}
  }
  return {bytes,allocatedBytes,recordBytes,recordFiles,files}
}

// Distinguish duplicate input keys, different tokens sharing the four hashed
// features, and byte-identical complete paragraph vectors. None is a hit rate.
function collisions({source,queries}:Trial){
  const keys=source.split('\n\n').map(p=>p.split(' ')[1])
  const terms=new Set(source.toLowerCase().match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu))
  const signatures=new Map<number,number>()
  function signature(term:string){
    const v=vectorize(term)
    return v.indexOf(1)|(v.indexOf(1,64)<<8)|(v.indexOf(1,128)<<16)|(v.indexOf(1,192)<<24)
  }
  for(const term of terms){
    const key=signature(term)
    signatures.set(key,1+(signatures.get(key)??0))
  }
  return {duplicateKeys:keys.length-new Set(keys).size,uniqueTerms:terms.size,
    aliasedTerms:terms.size-signatures.size,
    queriesWithAlias:queries.filter(q=>signatures.get(signature(q))!>1).length}
}
function duplicateRows(dir:string,n:number){
  const data=readFileSync(join(dir,'vec')),width=256*4
  assert.equal(data.length,n*width)
  const seen=new Set<string>()
  for(let i=0;i<data.length;i+=width)seen.add(sha(data.subarray(i,i+width)))
  return n-seen.size
}

async function product(dir:string,n:number,count:number,trial:Trial){
  const {source,records,queries}=trial
  const initial=records(count).map(r=>({...r,kind:'record',type:'Datum'}))
  const start=now()
  const g=Graph.create(dir,sample)
  const created=now()
  const file=g.ingest('input.txt',Buffer.from(source),{synthetic:true})
  const ingested=now()
  g.commit(initial)
  const seeded=now()
  function lookup(graph:Graph){
    const index=graph.index
    return (q:string)=>index.search(q,{kind:'chunk',limit:1,neighbors:false})[0]?.ordinal??-1
  }

  // Match storageControl: the initial source index is warm before the
  // record-only edits. Check it against both the live and reopened indexes.
  const warm=lookup(g)
  const indexed=now()
  assert.equal(g.chunks.length,n)
  const answers:number[]=[]
  let rebuildMs=0
  let replay!:Graph
  const measurement=await measure({
    commit:i=>{g.commit([{...initial[i],title:'Revision '+i}])},
    query:q=>{const id=warm(q);answers.push(id);return id},
    reopen(){
      replay=Graph.open(dir)
      const before=now()
      const search=lookup(replay)
      rebuildMs=now()-before
      return search
    }
  },n,queries)
  const beforeLive=now()
  const live=lookup(g)
  const liveRebuildMs=now()-beforeLive
  assert.deepEqual(queries.map(live),answers)
  assert.equal(replay.records.length,count)
  assert.equal(replay.chunks.length,n)
  assert.ok(replay.verify(file.id).verified)
  for(let i=0;i<queries.length;i++){
    const row=replay.get(initial[i].id)
    assert.ok(row?.kind==='record'&&row.version===2&&row.title==='Revision '+i)
    assert.equal(readFileSync(join(dir,recordPath(row)),'utf8'),replay.markdown(row.id))
  }
  const space=footprint(dir)
  assert.equal(space.recordFiles,count)
  return {...measurement,...space,verifiedWrites:queries.length,answers,
    createMs:created-start,ingestMs:ingested-created,batchMs:seeded-ingested,
    initialIndexMs:indexed-seeded,rebuildMs,liveRebuildMs}
}

async function control(dir:string,arm:Arm,n:number,count:number,seed:string,trial:Trial){
  mkdirSync(dir)
  const measured=await storageControl(dir,arm,n,count,seed)
  const space=footprint(dir)
  assert.equal(space.bytes,measured.bytes)
  let verifiedWrites=0
  if(arm!=='none'){
    const rows=readFileSync(join(dir,'rows'),'utf8').trimEnd().split('\n')
    assert.equal(rows.length,count+trial.queries.length)
    const initial=trial.records(count)
    for(let i=0;i<trial.queries.length;i++){
      assert.deepEqual(JSON.parse(rows[count+i]),{...initial[i],title:'Revision '+i})
      verifiedWrites++
    }
  }
  return {...measured,...space,verifiedWrites}
}

/** Disposable on-disk workload. The caller owns split reservation and reporting. */
export async function load(root:string,n:number,count:number,seed:string){
  const scratch=mkdtempSync(join(root,'b4-work-'))
  try{
    const trial=scale(n,seed)
    assert.ok(count>=trial.queries.length)
    const graph=await product(join(scratch,'graph'),n,count,trial)
    const results:Record<string,Awaited<ReturnType<typeof control>>>={}
    for(const arm of controls)results[arm]=await control(join(scratch,arm),arm,n,count,seed,trial)
    const diagnostics={...collisions(trial),duplicateVectors:duplicateRows(join(scratch,'flat'),n)}
    return {chunks:n,records:count,queries:trial.queries.length,sourceHash:sha(trial.source),
      queryLimit:1,embeddings:0,generations:0,graph,controls:results,collisions:diagnostics,
      pass:graph.pass&&graph.hits===trial.queries.length}
  }finally{rmSync(scratch,{recursive:true,force:true})}
}
