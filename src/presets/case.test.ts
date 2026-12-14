import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Graph} from '../engine/graph.js'
import {preset} from '../engine/workspace.js'
import {record,link} from '../engine/fixture.js'

test('case declarations keep attribution distinct from involvement and evidence',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-case-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const g=Graph.create(join(root,'test'),preset('case','test'))
  const speaker=record('speaker','PERSON')
  const assertion=record('attribution','ASSERTION')
  const fields={personRecordId:'speaker',attribution:'ANTICIPATED'}
  assert.throws(()=>g.commit([speaker,assertion]))
  assert.throws(()=>g.commit([speaker,{...assertion,fields:{...fields,statedAt:'2026-01-01'}}]))
  g.commit([speaker,{...assertion,fields},record('fact','FACT')])
  assert.throws(()=>g.commit([{...link('attribution','speaker','INVOLVES'),note:'Attribution'}]))
  g.commit([{...link('fact','speaker','INVOLVES'),note:'Named in account'},
    {...link('attribution','fact','CONTRADICTS'),note:'Review attribution'}])
  assert.equal(g.impact('fact').hits[0].severity,'low')
  assert.equal(g.impact('speaker').hits.length,0)
  assert.throws(()=>g.retire('speaker','Referenced'))
})
test('case phases and temporal order cannot contradict supplied values',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-case-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const g=Graph.create(join(root,'test'),preset('case','test'))
  const question=record('question','QUESTION')
  assert.throws(()=>g.commit([{...question,fields:{substatus:'ANSWERED'}}]))
  assert.throws(()=>g.commit([{...question,fields:{substatus:'UNANSWERED',answer:'Known'}}]))
  assert.throws(()=>g.commit([{...record('e','TIMELINE_EVENT'),fields:{eventDate:'2026-05-04',eventEndDate:'2026-05-03'}}]))
  g.commit([{kind:'context',data:{caseType:'criminal'}}])
  assert.throws(()=>g.commit([record('claim','CLAIM')]))
  g.commit([{...record('claim','CLAIM'),fields:{charge:{offense:'Synthetic charge'}}}])
})
