import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,unlinkSync,symlinkSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Graph} from './graph.js'
import {sample,record,link} from './fixture.js'
import {command} from '../cli/index.js'

function desk(t:TestContext){
  const root=mkdtempSync(join(tmpdir(),'aske-edits-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const dir=join(root,'desk'),g=Graph.create(dir,sample)
  g.commit([{...record('first'),text:'Earlier',summary:'Abstract'},record('second','Idea'),link('second','first')])
  const path=(type:string,id:string)=>join(dir,'records',type,id+'.md')
  const first=path('Datum','first'),second=path('Idea','second'),other=path('Datum','other')
  const read=(p:string)=>readFileSync(p,'utf8')
  const edit=(p:string,f:(s:string)=>string)=>writeFileSync(p,f(read(p)))
  const run=()=>command(['--graphs',root,'commit','desk','--author','Reviewer'])
  return {root,dir,g,first,second,other,read,edit,run}
}
const more='---\ntitle: "3.10"\n---\nNew evidence.\n'

test('plain files commit multiple records, bodies and links in one block through the CLI',async t=>{
  const {dir,g,first,second,other,read,edit,run}=desk(t)
  const before=g.head
  writeFileSync(other,more)
  edit(first,s=>s.replace('title: "first"','title: "no"').replace('summary: "Abstract"\n','')
    .replace('\nEarlier\n','\nUpdated\nparagraph\n'))
  edit(second,s=>s.replace('links: [','links: [{"type":"USES","to":"other"},'))
  await run()
  const live=Graph.open(dir)
  assert.equal(live.head,before+1)
  assert.equal(live.links.length,2)
  assert.equal(live.records.length,3)
  assert.equal(live.get('second')?.version,1)
  const r=live.get('first')
  assert.ok(r?.kind==='record')
  assert.equal(r.title,'no')
  assert.equal(r.text,'Updated\nparagraph')
  assert.equal(r.summary,undefined)
  assert.equal(r.author,'Reviewer')
  assert.equal(r.version,2)
  assert.match(read(second),/\[3.10\]/)
  assert.match(read(other),/New evidence\./)
  assert.equal(read(first),live.markdown('first'))
  await run()
  assert.equal(Graph.open(dir).head,before+1)
})

test('bad file, conflicting body, duplicate keys and stale versions fail atomically',t=>{
  const {g,dir,first,other,read,edit}=desk(t)
  const raw=read(first),pending=raw.replace('\nEarlier\n','\nNew body\n')
  writeFileSync(first,pending)
  for(const malformed of [more.replace('title:', 'title: "yes"\ntitle:'),more.replace('"3.10"','no'),
      more.replace('title:', 'id: "wrong"\ntitle:'),more.replace('title:', 'unknown: "data"\ntitle:')]){
    writeFileSync(other,malformed)
    assert.throws(()=>g.commitEdits())
    assert.equal(Graph.open(dir).head,g.head)
    assert.equal(read(first),pending)
  }
  unlinkSync(other)
  edit(first,s=>s.replace('text: "Earlier"','text: "Different"'))
  assert.throws(()=>g.commitEdits(),/conflict/i)
  writeFileSync(first,pending)
  g.commitEdits()
  writeFileSync(first,raw.replace('title: "first"','title: "Stale"'))
  assert.throws(()=>g.commitEdits(),/version|stale/i)
  assert.match(read(first),/Stale/)
})

test('generated changes are ignored, deletion regenerates and link removal is recorded',t=>{
  const {g,first,second,read,edit}=desk(t)
  const old=g.head
  edit(second,s=>s.replace('## Links','## Incorrect'))
  unlinkSync(first)
  g.commitEdits()
  assert.equal(g.head,old)
  assert.equal(read(first),g.markdown('first'))
  assert.equal(read(second),g.markdown('second'))
  edit(second,s=>s.replace(/^links: .*$/m,'links: []'))
  g.commitEdits()
  assert.equal(g.head,old+1)
  assert.equal(g.links[0].status,'retired')
  assert.equal(g.impact('first').hits.length,0)
})

test('an edited file left after durable append is recovered, unrelated edits survive',t=>{
  const {dir,g,first,second,other,read,edit}=desk(t)
  const dirty=read(first).replace('text: "Earlier"','text: "Current"')
  writeFileSync(first,dirty)
  writeFileSync(other,more)
  g.commitEdits()
  const committed=read(first)
  writeFileSync(first,dirty)
  writeFileSync(other,more)
  edit(second,s=>s.replace('title: "second"','title: "Independent"'))
  const restored=Graph.open(dir)
  assert.equal(read(first),committed)
  assert.equal(read(other),restored.markdown('other'))
  assert.match(read(second),/Independent/)
  assert.equal(restored.head,g.head)
})

test('no indirect edit paths or new record clobbering',t=>{
  const {g,dir,other}=desk(t)
  writeFileSync(other,more)
  assert.throws(()=>g.commit([record('other')]),/Pending/)
  mkdirSync(join(dir,'records','Goal'))
  symlinkSync(other,join(dir,'records','Goal','fake.md'))
  assert.throws(()=>g.commitEdits(),/symlink/i)
})

test('a clean stamp from another graph is not evidence of a local version',t=>{
  const {root,dir,first}=desk(t)
  const other=Graph.create(join(root,'stranger'),sample)
  other.commit([{...record('first'),title:'Different copy'}],{author:'Other author'})
  const copy=other.markdown('first')
  writeFileSync(first,copy)
  const loaded=Graph.open(dir)
  assert.equal(readFileSync(first,'utf8'),copy)
  assert.throws(()=>loaded.commitEdits(),/metadata/i)
  assert.throws(()=>loaded.commit([record('first')]),/Pending/)
})

test('an interrupted file import recovers on replay with exactly one edit',async t=>{
  const {killWriter}=await import('../bench/kill.js')
  const {dir,g,first,read,edit}=desk(t)
  edit(first,s=>s.replace('title: "first"','title: "Import"'))
  const script="const {Graph}=await import('"+new URL('./graph.js',import.meta.url).href+"'); "+
    "Graph.open("+JSON.stringify(dir)+").commitEdits()"
  const head=await killWriter('after',script,()=>Graph.open(dir).head)
  assert.equal(head,g.head+1)
  const recovered=Graph.open(dir)
  assert.equal(read(first),recovered.markdown('first'))
  assert.equal(recovered.commitEdits(),head)
  assert.equal(recovered.get('first')?.version,2)
})
