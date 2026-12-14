import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parity} from './parity.js'

test('all populated stores return the same metadata on an exact-ID probe',()=>{
  const rows=parity([{id:'a',text:'citrus'},{id:'b',text:'tree'}],'a')
  assert.deepEqual(rows.map(r=>r.hits),[0,1,1,1])
  assert.ok(rows[2].bytes>rows[1].bytes)
})
