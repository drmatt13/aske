import test from 'node:test'
import assert from 'node:assert/strict'
import {Catalog} from './retrieval.js'
import {chunksOf,lineLocator,prepareSource} from './sources.js'
import type {RecordRow} from './model.js'

function record(id:string,updates:Partial<RecordRow>={}):RecordRow {
  return {kind:'record',id,type:'Evidence',title:id,fields:{},basis:[],sources:[],version:1,status:'active',
    at:'2026-12-01T00:00:00.000Z',author:'unit',...updates}
}

const source=prepareSource('notes.txt',Buffer.from('First line\n\nβeta note\n\nFinal note'),{},512)
const chunks=chunksOf(source.file,source.pages)
const line=lineLocator(source.file,source.pages,3,3)
const records=[
  record('first',{title:'archive',summary:'βeta',text:'orange',sources:[line],fields:{quality:1}}),
  record('second',{title:'archive archive',type:'Other',fields:{quality:'1'}}),
  record('third',{title:'archive',status:'retired'}),
]

test('BM25 separates namespaces and statuses, searches the title, summary and body, and filters before k',()=>{
  const catalog=new Catalog(records,chunks)
  assert.deepEqual(catalog.search('archive',{limit:1}).map(h=>h.id),['second'])
  assert.deepEqual(catalog.search('archive',{type:'Evidence',limit:1}).map(h=>h.id),['first'])
  assert.deepEqual(catalog.search('archive',{fields:{quality:1}}).map(h=>h.id),['first'])
  assert.deepEqual(catalog.search('archive',{status:'retired'}).map(h=>h.id),['third'])
  for(const q of ['βETA','orange']) assert.deepEqual(catalog.search(q).map(h=>h.id),['first'])
  assert.deepEqual(catalog.search('orange',{kind:'chunk'}),[])
  assert.deepEqual(catalog.search('    '),[])
  assert.throws(()=>catalog.search('x',{limit:0}))
  assert.throws(()=>catalog.search('x',{kind:'chunk',fields:{quality:1}}))
  assert.deepEqual(catalog.hits(catalog.lexical('archive')),catalog.search('archive'))
  assert.deepEqual(new Catalog(records,[]).lexical('archive'),catalog.lexical('archive'))
})

test('chunk hits identify overlapping records and adjacent chunks in only their own source',()=>{
  const demo=prepareSource('a.txt',Buffer.from('α\fβeta note'),{synthetic:true},512)
  const others=chunksOf(demo.file,demo.pages)
  const cited=record('page',{sources:[{kind:'page',file:demo.file.id,start:1,end:2}]})
  const catalog=new Catalog([...records,cited],[...chunks,...others])
  const [hit]=catalog.search('βeta',{kind:'chunk',file:source.file.id})
  assert.equal(hit.id,chunks[1].id)
  assert.deepEqual(hit.records,['first'])
  assert.deepEqual(hit.neighbors,[chunks[0].id,chunks[2].id])
  const [other]=catalog.search('βeta',{kind:'chunk',file:demo.file.id})
  assert.deepEqual(other.records,['page'])
  assert.deepEqual(other.neighbors,[others[0].id])
  const [last]=catalog.search('final',{kind:'chunk',neighbors:false})
  assert.deepEqual(last.neighbors,[])
  assert.deepEqual(last.records,[])
})

test('context prioritizes ranked seeds, then neighbors, and binds continuations to exact contents',()=>{
  const catalog=new Catalog(records,chunks)
  const seeds=[chunks[1].id,'first',chunks[1].id]
  const packet=catalog.context(seeds)
  assert.deepEqual(packet.items.map(r=>r.id),[chunks[1].id,'first',chunks[0].id,chunks[2].id])
  assert.equal(packet.continuation,undefined)
  assert.deepEqual(catalog.context(seeds,{neighbors:false}).items.map(r=>r.id),[chunks[1].id,'first'])
  const bytes=Buffer.byteLength(JSON.stringify(packet))
  assert.deepEqual(catalog.context(seeds,{bytes}),packet)
  const partial=catalog.context(seeds,{bytes:bytes-1})
  assert.ok(partial.continuation)
  assert.ok(Buffer.byteLength(JSON.stringify(partial))<bytes)
  const rest=catalog.context(seeds,{continuation:partial.continuation})
  assert.deepEqual([...partial.items,...rest.items],packet.items)
  const edited=new Catalog([{...records[0],version:2}],chunks)
  assert.throws(()=>edited.context(seeds,{continuation:partial.continuation}))
  assert.throws(()=>catalog.context(seeds,{bytes:10}))
  assert.throws(()=>catalog.context(['missing']))
  assert.deepEqual(catalog.context([]),{items:[]})
})
