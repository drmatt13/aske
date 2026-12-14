import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readTask,authorTrial} from './reader.js'
test('bounded tool does not grant unseen keys and measures delivered evidence',async()=>{
  const ask=async()=>({answer:'{"open":"item-000000000002"}',input:100,generated:12})
  const result=await readTask('start', ['123','456'],'item-000000000001',ask,()=>{throw Error('unexpected read')})
  assert.equal(result.calls,1)
  assert.ok(!result.complete&&!result.correct)
  const trial=await authorTrial(['a','b','c','d','e','f','g'],'none','',[],ask,()=>{throw Error('schema')})
  assert.equal(trial.valid,false)
})
