import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {Graph} from './graph.js'
import {sample,record} from './fixture.js'
test('explicit promotion copies cited bytes, pins the origin and never crosses the boundary on impact',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-promote-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const make=(name:string)=>Graph.create(join(root,name),{...sample,name})
  const a=make('a'),b=make('b')
  const code=a.ingest('audit.py',Buffer.from('assert False'),{language:'python'})
  a.commit([{...record('entry','Extract'),sources:[a.line(code.id,1,1)]}])
  a.promote('entry',b,{author:'tester'})
  const copy=b.records[0]
  assert.deepEqual(copy.basis,[{graph:'a',id:'entry',version:1}])
  assert.equal(b.resolve(copy.sources[0]),'assert False')
  assert.equal(b.verify(code.id).verified,true)
  assert.throws(()=>a.promote('entry',b))
  assert.throws(()=>a.promote('entry',a))
  assert.deepEqual(b.stale(()=>a),[])
  a.retire('entry','Recalled')
  assert.equal(b.stale(()=>a)[0].id,'entry')
  assert.equal(b.records[0].author,'tester')
})
