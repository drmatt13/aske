import {test} from 'node:test'
import assert from 'node:assert/strict'
import {address} from './workspace.js'
test('workspace accepts slugs only',()=>{
  assert.throws(()=>address('.','/tmp/x'))
  assert.throws(()=>address('.','../x'))
  assert.match(address('.','test-graph'),/test-graph$/)
})
