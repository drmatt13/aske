import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sizes, scale, gradeChecks, b0, gradeImpact, calibration } from './protocol.js'

test('scale queries each have one exact answer and an omitted check fails closed', () => {
  for (const [n] of sizes){
    const {source,queries}=scale(n,'dev')
    for (const q of queries) assert.equal(source.split(q).length,2)
  }
  assert.equal(gradeChecks(b0,{}).pass,false)
  assert.deepEqual(gradeImpact(calibration,[1.3,1.2],1).means,[true,true])
})
