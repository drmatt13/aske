import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Graph} from './graph.js'
import {record,sample} from './fixture.js'

test('code revision keeps exact quotes, fails intake verification after tampering',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-code-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const g=Graph.create(join(root,'g'),sample)
  const f=g.ingest('pipeline.py',Buffer.from('# café\nexit(2)\n'),{language:'python'})
  const span=g.line(f.id,2,2)
  assert.equal(g.resolve(span),'exit(2)\n')
  g.commit([{...record('extract','Extract'),sources:[span],basis:[{id:f.id,version:1}]}])
  assert.equal(g.stale().length,0)
  const replacement=g.ingest('pipeline.py',Buffer.from('# revised\nexit(3)\n'),{language:'python'})
  assert.equal(g.stale()[0].id,'extract')
  assert.equal(g.resolve(span),'exit(2)\n')
  assert.equal(g.search('revised',{kind:'chunk'})[0].kind,'chunk')
  assert.ok(g.verify(f.id).verified)
  writeFileSync(join(g.dir,'sources',replacement.id+'.txt'),'changed')
  assert.throws(()=>g.verify(replacement.id),/integrity/)
})
test('a graph cannot load an arbitrary extractor or mutate the in-memory truth',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-pins-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const g=Graph.create(join(root,'example'),{...sample,extract:{text:'unavailable',pdf:'pdfkit/1'}})
  assert.throws(()=>g.ingest('a.txt',Buffer.from('abc')),/extractor/)
  g.commit([record('x')])
  assert.throws(()=>{g.records[0].title='forged'})
  assert.throws(()=>{g.manifest.levels[0].label='forged'})
})
test('manual pending edits survive open and block clobbering writes',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-edit-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const g=Graph.create(join(root,'example'),sample)
  g.commit([record('x')])
  const file=join(g.dir,'records/Datum/x.md')
  const edit=g.markdown('x').replace('title: "x"','title: "updated"')
  writeFileSync(file,edit)
  const loaded=Graph.open(g.dir)
  assert.equal(readFileSync(file,'utf8'),edit)
  assert.throws(()=>loaded.commit([record('x')]),/Pending edit/)
})
test('a vector store uses exact pre-ranking filters and a versioned manifest pin',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-pin-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const g=Graph.create(join(root,'test'),sample)
  g.commit([record('item'),record('other','Goal')])
  const before=g.head
  const matches=g.index.matches({type:'Datum'})
  assert.ok(matches('item')&&!matches('other'))
  assert.throws(()=>g.withWriter(()=>g.commit([record('collision')])))
  const head=g.configureEmbedding({plugin:'demo',model:'small',digest:'test',dimensions:2,input:'plain',metric:'cos'},'exact')
  assert.equal(head,before+1)
  assert.equal(Graph.open(g.dir).manifest.embedding?.dimensions,2)
})
