import assert from 'node:assert/strict'
import test,{type TestContext} from 'node:test'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Graph} from './graph.js'
import {sample,record,link} from './fixture.js'

function graph(t:TestContext,name='test',shape:unknown={...sample,name}){
  const root=mkdtempSync(join(tmpdir(),'aske-transitions-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return Graph.create(join(root,name),shape)
}

test('promoting a record and its multiple sources validates the entire destination before intake',t=>{
  const from=graph(t,'from'),to=graph(t,'to')
  const files=['first','second'].map(s=>from.ingest(s+'.txt',Buffer.from(s)))
  const sources=files.map(f=>from.line(f.id,1,1))
  from.commit([record('entity','Entity'),{...record('note'),sources,fields:{speaker:'entity'}}])
  const head=to.head
  assert.throws(()=>from.promote('note',to),/reference/)
  assert.equal(to.head,head)
  assert.equal(to.files.length,0)
  assert.equal(existsSync(join(to.dir,'sources')),false)
  to.commit([record('entity','Entity')])
  from.promote('note',to)
  const reopened=Graph.open(to.dir)
  assert.equal(reopened.head,head+2)
  assert.deepEqual(sources.map(s=>reopened.resolve(s)),['first','second'])
  assert.deepEqual(reopened.records.find(r=>r.id==='note')?.basis,[{graph:'from',id:'note',version:1}])
  assert.equal(reopened.check().verified.length,2)
})

test('a late code conflict does not leave an earlier promoted source behind',t=>{
  const from=graph(t,'from'),to=graph(t,'to')
  const a=from.ingest('a.txt',Buffer.from('first'))
  const b=from.ingest('code.py',Buffer.from('x = 1'),{language:'python'})
  from.commit([{...record('note'),sources:[from.line(a.id,1,1),from.line(b.id,1,1)]}])
  to.ingest('code.py',Buffer.from('x = 2'),{language:'python'})
  const before=to.head
  assert.throws(()=>from.promote('note',to),/Conflicting code/)
  assert.equal(to.head,before)
  assert.equal(to.get(a.id),undefined)
  assert.equal(existsSync(join(to.dir,'sources',a.id+'.txt')),false)
})

test('deduplicating a known replacement still invalidates pins, while reactivating old code fails explicitly',t=>{
  const g=graph(t)
  const old=g.ingest('before.txt',Buffer.from('before'))
  const content=Buffer.from('after'),existing=g.ingest('existing.txt',content)
  g.commit([{...record('depends'),basis:[{id:old.id,version:1}]}])
  assert.throws(()=>g.ingest('before.txt',content,{replace:'absent'}),/predecessor/)
  const head=g.head
  assert.equal(g.ingest('before.txt',content,{replace:old.id}).id,existing.id)
  assert.equal(g.get(old.id)?.status,'superseded')
  assert.equal(g.stale()[0].id,'depends')
  assert.equal(g.head,head+1)
  g.ingest('before.txt',content,{replace:old.id})
  assert.equal(g.head,head+1)
  const code=(s:string)=>g.ingest('x.py',Buffer.from(s),{language:'python'})
  code('x = 1')
  const latest=code('x = 2')
  assert.throws(()=>code('x = 1'),/superseded|reactivat/i)
  assert.equal(g.get(latest.id)?.status,'active')
})

test('direct replacement cannot hijack a live ID or bypass rejection and staleness checks',t=>{
  const g=graph(t)
  g.commit([record('source'),record('existing')])
  g.proposeReplacement(['source'],[record('proposal')])
  const decline={kind:'record',id:'proposal',rejectedAt:new Date().toISOString(),rejectionReason:'Needs review'}
  g.commit([decline])
  assert.throws(()=>g.replace(['source'],[record('existing')]))
  assert.throws(()=>g.replace(['source'],[record('proposal')]))
  assert.throws(()=>g.replace(['source'],[{...record('new'),rejectedAt:decline.rejectedAt,rejectionReason:'Invalid'}]))
  assert.throws(()=>g.acceptReplacement('proposal'))
  g.commit([{kind:'record',id:'proposal',rejectedAt:null,rejectionReason:null}])
  g.commit([{kind:'record',id:'source',title:'Updated input'}])
  assert.throws(()=>g.replace(['source'],[record('proposal')]))
  assert.throws(()=>g.acceptReplacement('proposal'))
  assert.equal(g.get('source')?.status,'active')
  g.proposeReplacement(['source'],[record('fresh')])
  g.acceptReplacement('fresh')
  assert.equal(g.get('source')?.status,'superseded')
  assert.equal(g.get('fresh')?.status,'active')
})

test('a change of attributed speaker rechecks existing incident links',t=>{
  const shape={...sample,records:{...sample.records,Datum:{...sample.records.Datum,attribution:true}}}
  const g=graph(t,'example',shape)
  const attribution=(speaker:string)=>({...record('claim'),fields:{speaker}})
  const involved=link('claim','other','NAMES')
  g.commit([record('speaker','Entity'),record('other','Entity'),attribution('speaker'),involved])
  assert.throws(()=>g.commit([attribution('other')]),/Attribution/)
  g.commit([attribution('other'),{...involved,status:'retired',reason:'Now attributed directly'}])
  assert.equal(Graph.open(g.dir).links[0].status,'retired')
})

test('declining a provisional proposal retains its reason and earlier provisional version',t=>{
  const g=graph(t)
  g.commit([{...record('draft'),status:'proposed',provisional:true}])
  g.retire('draft','No independent evidence')
  const copy=Graph.open(g.dir)
  const current=copy.get('draft'),prior=copy.version('draft',1)
  assert.ok(current?.kind==='record'&&current.status==='retired'&&!current.provisional)
  assert.equal(current.reason,'No independent evidence')
  assert.ok(prior?.kind==='record'&&prior.provisional)
})
