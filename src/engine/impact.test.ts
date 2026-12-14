import assert from 'node:assert/strict'
import {test} from 'node:test'
import {sample} from './fixture.js'
import {manifest} from './model.js'
import {impact} from './impact.js'
const m=manifest.parse(sample)
const nodes=[['a','Datum'],['b','Datum'],['c','Datum'],['i','Idea'],['w','Work'],['g','Goal'],['p','Entity']]
  .map(([id,type])=>({id,type,status:'active' as const}))
const arc=(from:string,to:string,type='USES',downReason?:string)=>({from,to,type,downReason,id:from+type+to,status:'active' as const})
test('support silence counts *other* distinct active supports, keeps walking',()=>{
  const edges=[arc('a','i','HELPS'),arc('b','i','HELPS'),arc('g','i')]
  const two=impact(m,nodes,edges,'a')
  assert.deepEqual(two.hits.map(h=>h.id),['i','g'])
  const three=impact(m,nodes,[...edges,arc('c','i','HELPS')],'a')
  assert.deepEqual(three.hits.map(h=>h.id),['g'])
  assert.equal(three.suppressed[0].id,'i')
})
test('declaration, same level, down reason, execution rank, both directions and independent causes',()=>{
  const edges=[arc('a','b','DISPUTES'),arc('w','a'),arc('i','a'),arc('g','w'),arc('g','i'),arc('c','g'),arc('p','g','DISPUTES','ignored')]
  const walk=impact(m,nodes,edges,'a')
  assert.equal(walk.hits.find(h=>h.id==='g')?.causes.length,2)
  assert.deepEqual(impact(m,nodes,edges,'g').hits,[])
  assert.deepEqual(impact(m,nodes,edges,'p').hits,[])
  assert.equal(impact(m,nodes,[arc('c','g','USES','new scope')],'g').hits[0].id,'c')
  assert.equal(impact(m,nodes,edges,'b','accept').hits.some(h=>h.id==='g'),false)
  assert.equal(impact(m,nodes,edges,'b').hits.some(h=>h.id==='g'),true)
})
test('load is one opt-in hop, no sibling of a sibling',()=>{
  const edges=[arc('i','a'),arc('i','b'),arc('w','b'),arc('w','c')]
  assert.deepEqual(impact(m,nodes,edges,'a').hits.map(h=>h.id),['i'])
  const enabled={...m,impact:{...m.impact,sibling:true}}
  assert.deepEqual(impact(enabled,nodes,edges,'a').hits.map(h=>h.id),['i','b'])
})
test('path explosion fails explicitly',()=>{
  const many=Array.from({length:50},(_,i)=>({id:'r'+i,type:'Datum',status:'active' as const}))
  assert.throws(()=>impact(m,many,many.flatMap(a=>many.map(b=>arc(a.id,b.id))),'r0'),/100000/)
})
