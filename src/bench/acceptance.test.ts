import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assessStorage, assessPreset, guidePacket } from './acceptance.js'
test('absence of storage observations cannot pass',()=>{
  assert.throws(()=>assessStorage({} as never))
  assert.throws(()=>assessPreset({} as never))
  assert.equal(guidePacket('none','hello','hi',[]),'')
  assert.equal(guidePacket('markdown','# A\n## Manifest\nbody','manifest',[]),'## Manifest\nbody')
})
