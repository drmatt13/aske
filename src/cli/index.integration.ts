import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {sample} from '../engine/fixture.js'
import {command} from './index.js'

function setup(t:TestContext){
  const dir=mkdtempSync(join(tmpdir(),'aske-cli-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const manifest=join(dir,'sample.json')
  writeFileSync(manifest,JSON.stringify(sample))
  const root=join(dir,'graphs')
  const run=(...args:string[])=>command(['--graphs',root,'--author','Aster',...args])
  return {dir,root,manifest,run}
}

test('CLI creates a graph, cites exact code bytes, walks, packs, verifies and checks a revision',async t=>{
  const {dir,root,manifest,run}=setup(t)
  assert.deepEqual(await run('graph','list'),[])
  await run('graph','create','notes','--manifest',manifest)
  assert.deepEqual(await run('graph','list'),['notes'])
  const code=join(dir,'index.py')
  writeFileSync(code,'# α\r\nvalue = 42\r\n')
  const intake=await run('ingest','notes',code,'--format','code','--language','python','--reliability','C')
  assert.ok(intake&&typeof intake==='object'&&'id' in intake&&typeof intake.id==='string')
  const id=intake.id
  const lines=await run('locate','notes',id,'--lines','2:2')
  assert.deepEqual(lines,{kind:'line',file:id,start:2,end:2,byteStart:6,byteEnd:18})
  assert.equal(await run('resolve','notes',JSON.stringify(lines)),'value = 42\r\n')
  const report=await run('verify','notes',id)
  assert.deepEqual(report,{id,bytes:18,verified:true})
  const source={id:'origin',type:'Extract',title:'Source code',sources:[lines],basis:[{id,version:1}]}
  const input=join(dir,'source.json')
  writeFileSync(input,JSON.stringify(source))
  await run('record','add','notes','@'+input)
  await run('record','add','notes',JSON.stringify({id:'result',type:'Datum',title:'Result'}))
  await run('link','add','notes','result','USES','origin','--note','derived')
  const revised=await run('link','add','notes','result','USES','origin','--note','rechecked')
  assert.ok(revised&&typeof revised==='object'&&'version' in revised&&'note' in revised)
  assert.equal(revised.version,2)
  assert.equal(revised.note,'rechecked')
  const result=await run('impact','notes','origin','--event','reject')
  assert.ok(result&&typeof result==='object'&&'hits' in result&&Array.isArray(result.hits))
  assert.equal(result.hits[0].id,'result')
  const found=await run('search','notes','value','--chunks','--file',id,'--limit','1')
  assert.ok(Array.isArray(found))
  assert.deepEqual(found[0].records,['origin'])
  const packed=await run('context','notes',found[0].id,'result','--bytes','1600')
  assert.ok(packed&&typeof packed==='object'&&'items' in packed&&Array.isArray(packed.items))
  assert.equal(packed.items[0].text,'# α\r\nvalue = 42\r\n')
  assert.equal(packed.items[1].author,'Aster')
  await run('context','set','notes','{"subject":"CLI test"}')
  const info=await run('graph','show','notes')
  assert.ok(info&&typeof info==='object'&&'context' in info)
  assert.deepEqual(info.context,{kind:'context',version:1,data:{subject:'CLI test'}})
  await run('record','set','notes','{"id":"result","summary":"revised"}')
  const records=await run('search','notes','revised','--records','--type','Datum')
  assert.ok(Array.isArray(records))
  assert.equal(records[0].version,2)
  assert.deepEqual(await run('stale','notes'),[])
  writeFileSync(code,'value = 43')
  await run('ingest','notes',code,'--language','python')
  const stale=await run('stale','notes')
  assert.ok(Array.isArray(stale))
  assert.equal(stale[0].id,'origin')
  await run('retire','notes','result','--reason','new evidence')
  const checked=await run('graph','check','notes')
  assert.ok(checked&&typeof checked==='object'&&'records' in checked)
  assert.equal(checked.records,2)
  assert.ok('links' in checked)
  assert.equal(checked.links,1)
  assert.match(readFileSync(join(root,'notes','log.jsonl'),'utf8'),/"reason":"new evidence"/)
})

test('CLI rejects invalid combinations, unsafe identities and accidental overwrites',async t=>{
  const {run,manifest,dir}=setup(t)
  await assert.rejects(run('graph','create','bad','--manifest',manifest,'--preset','case'))
  await assert.rejects(run('graph','create','../bad','--manifest',manifest))
  await run('graph','create','demo','--manifest',manifest)
  const record='{"id":"one","title":"One","type":"Datum"}'
  await run('record','add','demo',record)
  await assert.rejects(run('record','add','demo',record))
  await assert.rejects(run('record','set','demo','{"id":"unknown","title":"New"}'))
  await assert.rejects(run('record','set','demo','{"id":"one","id":"two"}'))
  await assert.rejects(run('record','add','demo','{"kind":"context","data":{}}'))
  await assert.rejects(run('retire','demo','one'))
  await assert.rejects(run('impact','demo','one','--event','typo'))
  await assert.rejects(run('search','demo','one','--records','--chunks'))
  await assert.rejects(run('context','pack','demo','one','--bytes','abc'))
  await assert.rejects(run('link','add','demo','one','USES'))
  const file=join(dir,'pages.txt')
  writeFileSync(file,'alpha\fbeta')
  const source=await run('ingest','demo',file,'--synthetic')
  assert.ok(source&&typeof source==='object'&&'id' in source&&typeof source.id==='string')
  assert.deepEqual(await run('locate','demo',source.id,'--pages','1:2'),{kind:'page',file:source.id,start:1,end:2})
  await assert.rejects(run('locate','demo',source.id,'--pages','2:3'))
})

test('bin entry prints help, accepts JSON from stdin and exits nonzero on failure',async t=>{
  const {root,manifest,run}=setup(t)
  await run('graph','create','demo','--manifest',manifest)
  const main=fileURLToPath(new URL('index.js',import.meta.url))
  const execute=(...args:string[])=>spawnSync(process.execPath,[main,...args,'--graphs',root],{
    encoding:'utf8',input:'{"type":"Datum","title":"From stdin"}'
  })
  const usage=execute('--help')
  assert.equal(usage.status,0)
  assert.match(usage.stdout,/graph create/)
  const add=execute('record','add','demo','-')
  assert.equal(add.status,0,add.stderr)
  assert.equal(JSON.parse(add.stdout).id,'from-stdin')
  const unknown=execute('unknown')
  assert.equal(unknown.status,1)
  assert.match(unknown.stderr,/Unknown command/)
  assert.equal(unknown.stdout,'')
})

test('vector selection is explicit, reports fallback and rejects other providers',async t=>{
  const {manifest,run}=setup(t)
  await assert.rejects(run('graph','create','demo','--manifest',manifest,'--embedding','unknown:zero'),/Unsupported embedding/)
  await run('graph','create','demo','--manifest',manifest)
  await run('record','add','demo','{"type":"Datum","title":"Basalt"}')
  const result=await run('search','demo','basalt','--vector')
  assert.ok(result&&typeof result==='object'&&'ranker' in result&&'hits' in result&&'message' in result)
  assert.equal(result.ranker,'bm25')
  assert.match(String(result.message),/No embedding/)
  assert.ok(Array.isArray(result.hits))
  assert.equal(result.hits[0].id,'basalt')
  await assert.rejects(run('reembed','demo','--embedding','unknown:zero'),/Unsupported embedding/)
})

test('CLI examples create independent domain graphs',async t=>{
  const {run}=setup(t)
  for(const name of ['software','ml','biomedical','business','investigation']){
    await run('example',name)
    const report=await run('graph','check',name)
    assert.ok(report&&typeof report==='object'&&'records' in report&&Number(report.records)>=6)
  }
})

test('evidence needs the pinned local model and does not silently mix rankers',async t=>{
  const {run,manifest}=setup(t)
  await run('graph','create','notes','--manifest',manifest)
  await assert.rejects(run('evidence','notes','rain'),/reembed/)
})
