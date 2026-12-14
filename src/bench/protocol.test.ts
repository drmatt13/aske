import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scale, gradeScale, gradeAuthor, gradeWalk, cases, workload } from './protocol.js'

test('frozen workload has disjoint splits, exact scale, and independent evidence scores', () => {
  assert.equal(scale(1000,'dev').source.split('\n\n').length,1000)
  assert.notDeepEqual(workload('a'),workload('b'))
  assert.deepEqual(gradeWalk(['a','b'],['a'],'b'),{complete:false,correct:true})
  assert.equal(gradeAuthor(false,{},cases[0]),false)
  assert.equal(gradeScale([1,2,3,51],1000,50000).pass,false)
})
