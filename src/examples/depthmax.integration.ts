import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempSync,rmSync,cpSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {depthmax} from './depthmax.js'
import {workspace} from '../engine/workspace.js'
import {Graph} from '../engine/graph.js'

test('DepthMax keeps four independent histories, exact code spans and a retained failure',t=>{
  const dir=mkdtempSync(join(tmpdir(),'aske-planes-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  depthmax(dir)
  const {open,list,peer}=workspace(dir)
  assert.equal(list().length,4)
  const project=open('depthmax-project-volume'),dept=open('depthmax-dept-microstructure')
  const source=open('depthmax-private-scout'),org=open('depthmax-institutional')
  for(const g of [source,dept,project,org]){
    assert.equal(g.manifest.preset,'research')
    assert.ok(g.context?.data.knowledgePlane)
    assert.ok(g.check().verified.length||g.records.length)
  }
  const code=project.files.filter(f=>f.format==='code')
  assert.equal(code.length,3)
  for(const type of ['Skill','Experiment']){
    const r=project.records.find(r=>r.type===type)!
    assert.ok(r.sources.some(s=>s.kind==='line'&&project.resolve(s).includes('def feature')))
    assert.ok(project.stale(peer).some(s=>s.id===r.id))
    assert.match(project.markdown(r.id),/lines .*bytes/)
  }
  const earlier=Graph.open(project.dir,{asOf:project.head-1})
  assert.ok(!earlier.stale(peer).some(s=>s.id==='window-skill'||s.id==='trial'))
  const failure=project.records.find(r=>r.type==='Failure')!
  assert.equal(failure.fields.outcome,'failed')
  assert.ok(failure.fields.reason&&failure.fields.horizon&&failure.fields.regime)
  assert.equal(dept.stale(peer).find(s=>s.id==='volume')?.inputs[0].pin.version,1)
  assert.equal(dept.get('volume')?.version,1)
  assert.equal(source.get('volume')?.version,2)
  assert.ok(!source.impact('volume').hits.some(h=>h.id==='pattern'))
  const n=org.head
  project.commit([{kind:'record',id:'finding',title:project.records.find(r=>r.id==='finding')!.title}])
  assert.equal(org.stale(peer)[0].id,'finding')
  assert.equal(org.head,n)
  cpSync(org.dir,join(dir,'island'),{recursive:true})
  assert.equal(Graph.open(join(dir,'island')).stale()[0].inputs[0].reason,'missing')
  const current=project.records.find(r=>r.type==='MarketRegime')!
  project.commit([{...current,version:current.version+1}])
  assert.ok(project.stale(peer).find(r=>r.id==='finding')?.inputs.some(p=>p.pin.id===current.id))
})
