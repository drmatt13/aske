import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reach} from './reach.js'
test('diagnostic reports every depth up to component exhaustion',()=>{
  assert.deepEqual(reach('a',[['a','b'],['b','c'],['c','d'],['d','e']]),[1,2,3,4])
})
