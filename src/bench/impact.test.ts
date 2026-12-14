import test from 'node:test'
import assert from 'node:assert/strict'
import {sample,link,record} from '../engine/fixture.js'
import {manifest,linkId} from '../engine/model.js'
import {profile,levels} from './impact.js'

const spec=manifest.parse(sample)
const vertex=(id:string,type:string)=>({...record(id,type),status:'active' as const})
const edge=(from:string,to:string,type='USES')=>{
  const row=link(from,to,type)
  return {...row,id:linkId(row),status:'active' as const}
}
const rows=[vertex('alpha','Datum'),vertex('beta','Datum'),vertex('result','Idea'),
  vertex('conclusion','Goal'),vertex('org','Entity')]
const edges=[edge('alpha','result','HELPS'),edge('beta','result','HELPS'),edge('conclusion','result'),
  edge('alpha','org','NAMES')]

test('B1 measures actual default reach, both support thresholds and a separate non-chaining load hop',()=>{
  const data=profile(spec,rows,edges)
  assert.deepEqual(data.byOrigin.alpha.twoOther,[4,3,2,2,2,2])
  assert.deepEqual(data.byOrigin.alpha.twoTotal,[4,3,2,2,2,1])
  assert.deepEqual(data.byOrigin.alpha.added,['beta'])
  assert.deepEqual(data.graph.destinations.alpha,['conclusion','result'])
  assert.deepEqual(data.graph.destinations.org,[])
  assert.equal(data.graph.mean,1)
  assert.equal(data.twoTotalMean,.6)
  assert.equal(data.incrementalFlags,2)
  assert.equal(data.controls.none.flags,0)
  for(const arm of ['markdown','flat','keyed']){
    assert.deepEqual(data.controls[arm].differentOrigins,[])
    assert.equal(data.controls[arm].flags,data.graph.flags)
    assert.ok(data.controls[arm].lookupMs>=0 && data.controls[arm].setupMs>=0)
  }
  assert.equal(spec.impact.sibling,false)
})

test('B1 counts suppressed notifications without stopping their descendants or traversing proposed edges',()=>{
  const extra=vertex('third','Datum')
  const more=[...edges,edge('third','result','HELPS')]
  const data=profile(spec,[...rows,extra],more)
  assert.deepEqual(data.graph.destinations.alpha,['conclusion'])
  assert.deepEqual(data.byOrigin.alpha.suppressed,['result'])
  assert.equal(data.byOrigin.alpha.twoOther[5],1)
  const inactive=profile(spec,[...rows,extra],[...edges,{...more.at(-1)!,status:'proposed'}])
  assert.equal(inactive.links,edges.length)
  assert.deepEqual(inactive.graph.destinations.alpha,['conclusion','result'])
})

test('B1 same-level and no-level comparisons keep the same origins and indexed controls',()=>{
  const comparison=levels(spec,rows.slice(0,4),[
    edge('beta','alpha'),edge('result','beta'),edge('alpha','conclusion')
  ])
  assert.deepEqual(comparison.crossOnly.graph.destinations.alpha,[])
  assert.deepEqual(comparison.declared.graph.destinations.alpha,['beta','result'])
  assert.deepEqual(comparison.declared.graph.destinations.conclusion,[])
  assert.deepEqual(comparison.unrestricted.graph.destinations.conclusion,['alpha','beta','result'])
  for(const arm of [comparison.crossOnly,comparison.declared,comparison.unrestricted]){
    assert.deepEqual(arm.controls.keyed.differentOrigins,[])
    assert.equal(arm.graph.origins,4)
  }
})
