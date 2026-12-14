import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {demo,roundTrip} from '../bench/protocol.js'
import {Graph} from '../engine/graph.js'
import {exportCase,importCase,loadCase} from './cases.js'

for(const info of demo)test('B0 '+info.key+' lossless through disk and normalized lineage',async t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-bundle-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const bundle=await loadCase(info.key)
  const created=importCase(root,bundle)
  const g=Graph.open(created.dir)
  assert.equal(g.records.length,info.records)
  assert.equal(g.live.length,info.active)
  assert.equal(g.links.length,info.links)
  assert.equal(g.files.length,info.documents)
  assert.equal(g.check().verified.length,info.documents)
  assert.ok(g.files.every(f=>f.synthetic))
  for(const r of g.records){
    if(r.type==='DOCUMENT'){
      assert.ok(g.resolve(r.sources[0]).includes(r.text!))
      assert.ok(g.get(r.sources[0].file))
    }
    if(r.type==='ASSERTION'){
      const p=g.get(String(r.fields.personRecordId))
      assert.ok(p?.kind==='record'&&p.type==='PERSON')
    }
    for(const id of r.replaces??[])assert.ok(r.basis.some(p=>p.id===id))
    if(r.status==='superseded')assert.ok(g.records.some(s=>s.replaces?.includes(r.id)))
  }
  assert.equal(g.records.filter(r=>r.rejectedAt&&r.rejectionReason).length,info.key==='oj'?1:0)
  if(info.key==='oj'){
    assert.equal(g.records.filter(r=>r.replaces?.includes('theory-investigation-broad')).length,3)
    assert.equal(g.records.find(r=>r.id==='fact-coc-integrity')?.replaces?.length,3)
    assert.deepEqual(g.records.find(r=>r.id==='fact-tod-v4')?.replaces,['fact-tod-v3'])
  }else assert.equal(g.live.filter(r=>g.pending(r.id).length).length,3)
  assert.equal(roundTrip(bundle,exportCase(g)),true)
  assert.ok(!('agentThread' in bundle)&&!('agentInstructions' in bundle))
})
