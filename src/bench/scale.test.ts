import {test} from 'node:test'
import assert from 'node:assert/strict'
import {measure} from './scale.js'

test('scale refuses a broken search and checks warm queries on reopen',async()=>{
  const data=['alpha','beta']
  let open=false
  const query=(s:string)=>data.indexOf(s)
  const trial={commit:()=>{},query,reopen:()=>{open=true;return query}}
  const scores=await measure(trial,1000,['alpha','beta'])
  assert.ok(open&&scores.pass)
  await assert.rejects(measure({...trial,reopen:()=>()=>-1},1000,['alpha']))
})
