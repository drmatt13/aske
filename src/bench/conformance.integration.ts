import {test} from 'node:test'
import assert from 'node:assert/strict'
import {conformance} from './conformance.js'
import {presets} from './protocol.js'

test('the same portable chain renders and invalidates in each unmodified preset',()=>{
  const results=conformance('local-test')
  assert.deepEqual(results.map(r=>r.name),presets)
  for(const r of results){
    assert.equal(r.pass,true)
    assert.equal(r.found,true)
    assert.ok(r.bytes>0)
    assert.deepEqual(r.controls.map(c=>c.hits),[0,1,1,1])
  }
})
