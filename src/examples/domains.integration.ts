import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Graph} from '../engine/graph.js'
import {level} from '../engine/model.js'
import {domain,domains} from './domains.js'

function root(t:TestContext){
  const path=mkdtempSync(join(tmpdir(),'aske-domains-'))
  t.after(()=>rmSync(path,{recursive:true,force:true}))
  return path
}

test('the five examples reopen with cited evidence and distinct work and entity bands',t=>{
  const dir=root(t)
  assert.deepEqual(domains,['software','ml','biomedical','business','investigation'])
  assert.throws(()=>domain(dir,'../scratch'))
  for(const name of domains){
    const g=Graph.open(domain(dir,name).dir),m=g.manifest
    assert.equal(m.name,name)
    assert.equal(m.preset,name)
    assert.ok(g.files.every(f=>f.synthetic&&g.verify(f.id).verified))
    assert.deepEqual(g.stale(),[])
    for(const band of m.levels)assert.ok(g.live.some(r=>band.types.includes(r.type)),name+' '+band.label)
    const sources=g.live.filter(r=>level(m,r.type)===4)
    for(const r of sources){
      assert.ok(r.sources.length)
      for(const s of r.sources){
        assert.ok(g.resolve(s).trim())
        assert.ok(r.basis.some(p=>p.id===s.file&&p.version===1))
      }
    }
    const entities=g.live.filter(r=>m.entities.includes(r.type))
    assert.ok(entities.length)
    for(const entity of entities)assert.deepEqual(g.impact(entity.id).hits,[])
    const work=g.live.find(r=>m.execution.includes(r.type))!
    assert.equal(level(m,work.type),2)
    const targets=g.impact('source').hits.map(h=>h.id)
    assert.ok(targets.includes('goal')&&targets.includes('work'))
    assert.ok(!targets.some(id=>entities.some(e=>e.id===id)))
    assert.ok(g.check().verified.length)
  }
})

test('ML run pins both source cards, while entity labels and future plans stay independent',t=>{
  const g=domain(root(t),'ml')
  assert.equal(level(g.manifest,'Run'),3)
  assert.ok(g.manifest.execution.includes('ExperimentPlan'))
  assert.ok(g.manifest.entities.includes('Dataset')&&g.manifest.entities.includes('Model'))
  for(const type of ['TESTED_BY','VALIDATED_BY','REPRODUCED_BY'])assert.ok(g.manifest.links[type])
  g.commit([
    {kind:'record',id:'dataset',title:'Renamed data collection'},
    {kind:'record',id:'model',title:'Renamed classifier'},
    {kind:'record',id:'work',title:'Reschedule the proposed repeat'}
  ])
  assert.deepEqual(g.stale(),[])
  assert.deepEqual(g.impact('work').hits,[])
  for(const [index,id] of ['dataset-card','model-card'].entries()){
    assert.ok(g.impact(id).hits.some(h=>h.id==='run'))
    g.commit([{kind:'record',id,summary:'Reissued after a metadata correction'}])
    const changes=g.stale()
    assert.deepEqual(changes.map(r=>r.id),['run'])
    assert.equal(changes[0].inputs.length,index+1)
    assert.equal(changes[0].inputs[index].pin.id,id)
  }
})

test('software changes invalidate exact code consumers and leave log extracts current',t=>{
  const g=domain(root(t),'software')
  const code=g.files.find(f=>f.format==='code')!
  assert.ok(code.language)
  const span=g.records.find(r=>r.type==='CodeSpan')!.sources[0]
  assert.equal(span.kind,'line')
  g.ingest(code.name,Buffer.from('export const sku = raw => raw.trim()\n'),{language:'javascript',synthetic:true})
  const stale=g.stale().map(r=>r.id)
  assert.ok(stale.includes('formatter')&&stale.includes('test'))
  assert.ok(!stale.includes('source'))
})

test('a replacement dataset file also invalidates the run before its card is revised',t=>{
  const g=domain(root(t),'ml')
  const card=g.records.find(r=>r.type==='DatasetCard')!
  const original=g.files.find(f=>f.id===card.sources[0].file)!
  g.ingest(original.name,Buffer.from('Tile labels v3 · revised validation split.'),{
    replace:original.id,synthetic:true
  })
  const stale=g.stale()
  assert.deepEqual(stale.map(r=>r.id).sort(),['dataset-card','run'])
  assert.ok(stale.every(r=>r.inputs[0].pin.id===original.id))
  assert.equal(g.get(card.id)?.version,1)
  assert.ok(g.verify(original.id).verified)
})

test('sensitive examples separate file reliability, report credibility and author confidence',t=>{
  const dir=root(t)
  for(const name of ['biomedical','investigation']){
    const g=domain(dir,name)
    const report=g.records.find(r=>level(g.manifest,r.type)===3)!
    const assessment=g.records.find(r=>r.type==='Assessment')!
    assert.ok(g.files[0].reliability)
    assert.ok(report.fields.credibility)
    assert.ok(!('confidence'in report.fields))
    assert.ok(assessment.author&&assessment.fields.confidence)
    assert.ok(assessment.basis.some(p=>p.id===report.id))
    assert.throws(()=>g.commit([{kind:'record',id:report.id,fields:{reliability:'A'}}]))
    assert.throws(()=>g.commit([{kind:'record',id:assessment.id,fields:{credibility:'1'}}]))
    const supports=g.links.find(e=>e.type==='SUPPORTS')!
    assert.throws(()=>g.commit([{kind:'link',from:supports.from,to:supports.to,type:supports.type,strength:.9}]))
    g.commit([{kind:'record',id:report.id,fields:{credibility:name==='biomedical'?'unverified':'6'}}])
    assert.equal(g.stale().find(r=>r.id===assessment.id)?.inputs[0].pin.id,report.id)
    assert.deepEqual(g.get(assessment.id),assessment)
  }
})
