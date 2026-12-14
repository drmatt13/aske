import {test} from 'node:test'
import assert from 'node:assert/strict'
import {storage} from './storage.js'
test('B0 development storage, fault injection and path controls',async()=>{
  const result=await storage('aske-v2-dev-2026')
  assert.equal(result.pass,true)
})
