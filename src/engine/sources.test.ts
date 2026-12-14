import test from 'node:test'
import assert from 'node:assert/strict'
import {sha} from './codec.js'
import {chunksOf,fileSchema,lineLocator,locatorSchema,prepareSource,resolveLocator} from './sources.js'

test('intake hashes original bytes, preserves BOM, UTF-8 and CRLF and pins its chunker',()=>{
  const input=Buffer.from('\uFEFFhello\r\nβeta 🦉\r\nlast')
  const {file,pages}=prepareSource('note.md',input,{reliability:'C'},12)
  assert.equal(file.id,sha(input))
  assert.equal(file.size,input.length)
  assert.equal(file.format,'markdown')
  assert.equal(file.reliability,'C')
  assert.equal(file.extractor,'text/1')
  assert.equal(file.chunker,'structural/1/12')
  assert.deepEqual(pages,[input.toString()])
  const line=lineLocator(file,pages,2,2)
  assert.deepEqual(line,{file:file.id,kind:'line',start:2,end:2,byteStart:10,byteEnd:22})
  assert.equal(resolveLocator(line,file,pages),'βeta 🦉\r\n')
  assert.throws(()=>resolveLocator({...line,byteStart:1},file,pages))
  assert.throws(()=>lineLocator(file,pages,0,1))
  assert.throws(()=>lineLocator(file,pages,2,4))
  assert.equal(resolveLocator(lineLocator(file,pages,2,3),file,pages),'βeta 🦉\r\nlast')
  assert.throws(()=>prepareSource('bad.txt',Buffer.from([0xff]),{},512))
  assert.throws(()=>prepareSource('../file',input,{},512))
  assert.throws(()=>prepareSource('x',input,{},3))
  assert.throws(()=>fileSchema.parse({...file,status:'retired'}))
  assert.throws(()=>fileSchema.parse({...file,chunker:'custom/1/10'}))
})

test('code uses language, indentation, blank lines and byte-exact spans without evaluation',()=>{
  const code='def one():\n    return 1\ndef two():\n    return 2\n\nraise Exception()\n'
  const data=Buffer.from(code)
  assert.throws(()=>prepareSource('sample.py',data,{format:'code'},512))
  const {file,pages}=prepareSource('sample.py',data,{format:'code',language:'python'},512)
  assert.equal(file.language,'python')
  const chunks=chunksOf(file,pages)
  assert.deepEqual(chunks.map(c=>c.text.trim()),['def one():\n    return 1','def two():\n    return 2','raise Exception()'])
  assert.equal(resolveLocator(lineLocator(file,pages,3,4),file,pages),'def two():\n    return 2\n')
  assert.throws(()=>lineLocator(file,pages,7,7))
  assert.deepEqual(chunksOf(file,pages),chunks)
  assert.equal(new Set(chunks.map(c=>c.id)).size,chunks.length)
  for (const c of chunks) assert.equal(data.subarray(c.start,c.end).toString(),c.text)
})

test('UTF-8 chunk boundaries and spans never split scalar values',()=>{
  const bytes=Buffer.from('é🦉🚃 abcde\n\n中')
  const {file,pages}=prepareSource('a.txt',bytes,{},4)
  const chunks=chunksOf(file,pages)
  assert.equal(chunks.map(c=>c.text).join('').replace(/\s/g,''),'é🦉🚃abcde中')
  for(const c of chunks){
    assert.ok(c.end-c.start<=4)
    assert.equal(Buffer.byteLength(c.text),c.end-c.start)
    assert.equal(resolveLocator({kind:'span',file:file.id,page:1,start:c.start,end:c.end},file,pages),c.text)
  }
  assert.throws(()=>resolveLocator({kind:'span',file:file.id,page:1,start:1,end:4},file,pages))
  assert.throws(()=>resolveLocator({kind:'span',file:file.id,page:1,start:0,end:bytes.length+1},file,pages))
  assert.throws(()=>chunksOf(file,['changed']))
})

test('page ranges include endpoints and preserve empty synthetic pages',()=>{
  const {file,pages}=prepareSource('demo.txt',Buffer.from('page one\f\fpage three'),{synthetic:true},512)
  assert.deepEqual(file.pages,[8,0,10])
  assert.deepEqual(chunksOf(file,pages).map(c=>c.page),[1,3])
  const range={kind:'page' as const,file:file.id,start:2,end:3}
  assert.equal(resolveLocator(range,file,pages),'\fpage three')
  assert.throws(()=>resolveLocator({...range,end:4},file,pages))
  assert.throws(()=>resolveLocator({...range,file:'0'.repeat(64)},file,pages))
  assert.throws(()=>locatorSchema.parse({...range,start:3,end:2}))
  assert.throws(()=>lineLocator(file,pages,1,1))
})

test('time and region locators validate without fabricating text',()=>{
  const {file,pages}=prepareSource('x.txt',Buffer.from('x'),{},512)
  const time={kind:'time' as const,file:file.id,startMs:0,endMs:1500,speaker:'A'}
  const region={kind:'region' as const,file:file.id,page:1,box:[0,0,.5,1] as [number,number,number,number]}
  assert.equal(resolveLocator(time,file,pages),'')
  assert.equal(resolveLocator(region,file,pages),'')
  for(const bad of [{...time,startMs:-1},{...time,endMs:0},{...time,startMs:1.5},
    {...region,box:[.5,0,.7,.9]},{...region,box:[0,0,1,-1]},{...region,box:[0,0,0,0]}]){
    assert.throws(()=>locatorSchema.parse(bad))
  }
  assert.throws(()=>resolveLocator({...region,page:2},file,pages))
})

test('immutable external repository reference contains no executable or searchable data',()=>{
  const source=Buffer.from('repo tree')
  const options={format:'external' as const,uri:'https://example.invalid/repository',commit:'a'.repeat(40),path:'src/features.py'}
  const {file,pages}=prepareSource('features.py',source,options,512)
  assert.equal(file.id,sha(source))
  assert.equal(file.uri,options.uri)
  assert.deepEqual(pages,[])
  assert.deepEqual(chunksOf(file,pages),[])
  assert.throws(()=>prepareSource('features.py',source,{...options,commit:'branch'},512))
  assert.throws(()=>prepareSource('features.py',source,{...options,path:'../outside'},512))
  assert.throws(()=>prepareSource('features.py',source,{...options,path:undefined},512))
})
