import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample} from './fixture.js'
import {manifest,level,slug,canonical,json} from './model.js'
test('bands form a partition and the execution plane propagates at rank two',()=>{
  const m=manifest.parse(sample)
  assert.equal(level(m,'Entity'),0)
  assert.equal(level(m,'Work'),2)
  assert.equal(level(m,'Extract'),4)
  assert.throws(()=>manifest.parse({...m,entities:['Goal','Entity']}))
  assert.throws(()=>manifest.parse({...m,records:{...m.records,New:{}}}))
  assert.throws(()=>manifest.parse({...m,links:{Bad:{...m.links.USES,reliance:'none'}}}))
  assert.throws(()=>manifest.parse({...m,execution:[]}))
})
test('canonical values are unambiguous and IDs are safe for filenames',()=>{
  assert.equal(canonical({z:1,a:{y:2,b:4}}),'{"a":{"b":4,"y":2},"z":1}')
  for(const bad of ['../a','/x','aa--b','a.b','CON','con','x/','..'])assert.throws(()=>slug.parse(bad))
  assert.throws(()=>json('{"a":1,"\\u0061":2}'))
  assert.throws(()=>json('{"__proto__":"x"}'))
})
