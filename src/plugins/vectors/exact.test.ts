import test from 'node:test'
import assert from 'node:assert/strict'
import {Exact} from './exact.js'

test('exact cosine filters before ranking and sorts tied IDs deterministically',async()=>{
  const index=new Exact(),query=Float32Array.of(1,0)
  await index.build(['z','a','b'],[query,Float32Array.of(4,0),Float32Array.of(3,4)])
  assert.deepEqual(await index.search(query,2),[{id:'a',score:1},{id:'z',score:1}])
  assert.deepEqual(await index.search(query,1,id=>id==='b'),[{id:'b',score:.6}])
  assert.deepEqual(await index.search(query,2,()=>false),[])
})

test('an invalid replacement index cannot damage an earlier build',async()=>{
  const index=new Exact(),query=Float32Array.of(1,0)
  await index.build(['a'],[query])
  await assert.rejects(index.build(['x','x'],[query,query]))
  await assert.rejects(index.build(['x'],[]))
  await assert.rejects(index.build(['x','y'],[query,Float32Array.of(1)]))
  for(const invalid of [Float32Array.of(0,0),Float32Array.of(1,NaN),Float32Array.of(Infinity,1)]){
    await assert.rejects(index.build(['x'],[invalid]))
    await assert.rejects(index.search(invalid,1))
  }
  await assert.rejects(index.search(Float32Array.of(1),1))
  assert.deepEqual(await index.search(query,1),[{id:'a',score:1}])
})
