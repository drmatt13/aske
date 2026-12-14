import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {controls} from './protocol.js'
import {load} from './load.js'

test('small scale adapter checks persisted edits, rendered files, warm and reopened source queries',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'aske-load-unit-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const r=await load(dir,80,48,'load-unit')
  assert.equal(r.chunks,80)
  assert.equal(r.records,48)
  assert.equal(r.queries,40)
  assert.equal(r.graph.hits,40)
  assert.equal(r.graph.recordFiles,48)
  assert.ok(r.graph.recordBytes>0&&r.graph.bytes>r.graph.recordBytes)
  assert.ok(r.graph.openMs>=r.graph.rebuildMs)
  assert.equal(r.controls.none.hits,0)
  assert.equal(r.controls.keyed.hits,40)
  assert.equal(r.controls.markdown.hits,40)
  assert.equal(r.controls.flat.bytes-r.controls.keyed.bytes,80*256*4)
  assert.ok(r.collisions.uniqueTerms>=80)
  assert.ok(r.collisions.aliasedTerms>=0)
  assert.equal(r.collisions.duplicateKeys,0)
  for(const arm of ['graph',...controls]){
    const result=arm==='graph'?r.graph:r.controls[arm]
    assert.equal(result.times.length,40)
    assert.equal(result.lookup.length,40)
    assert.equal(result.verifiedWrites,arm==='none'?0:40)
    assert.equal(result.p95,[...result.times].sort((a,b)=>a-b)[37])
    assert.equal(result.lookupP95,[...result.lookup].sort((a,b)=>a-b)[37])
    assert.ok(result.hits>=0&&result.hits<=40)
  }
  assert.deepEqual(readdirSync(dir),[])
})
