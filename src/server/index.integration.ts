import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,rmSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Graph} from '../engine/graph.js'
import {link,record,sample} from '../engine/fixture.js'
import {asset} from './assets.js'
import {serve} from './index.js'
import type {GraphView,ImpactView} from './types.js'

function scratch(t:TestContext){
  const dir=mkdtempSync(join(tmpdir(),'aske-http-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

async function host(t:TestContext){
  const root=scratch(t)
  const server=await serve(root,0)
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())))
  const address=server.address()
  assert.ok(address&&typeof address==='object')
  assert.equal(address.address,'127.0.0.1')
  const {port}=address
  const get=(path:string,headers:Record<string,string>={},method='GET')=>new Promise<{
    status:number,headers:Record<string,unknown>,body:string
  }>((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port,path,method,headers,agent:false},res=>{
      let body=''
      res.setEncoding('utf8')
      res.on('data',part=>body+=part)
      res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,body}))
      res.on('error',reject)
    })
    req.on('error',reject)
    req.end()
  })
  const json=async <T>(path:string):Promise<T>=>{
    const {status,headers,body}=await get(path)
    assert.equal(status,200,body)
    assert.match(String(headers['content-type']),/^application\/json/)
    assert.equal(headers['cache-control'],'no-store')
    return JSON.parse(body)
  }
  return {root,get,json,port}
}

test('loopback graph views read the latest commit, exact Markdown and source pages without repairing files',async t=>{
  const {root,json}=await host(t)
  assert.deepEqual(await json('/graphs'),[])
  const upstream=Graph.create(join(root,'lab'),{...sample,name:'lab'})
  upstream.commit([record('parent')])
  const g=Graph.create(join(root,'notes'),{...sample,name:'notes'})
  const code='throw Error("inert")\n// </script> α'
  const file=g.ingest('source.js',Buffer.from(code),{format:'code',language:'javascript'})
  const pages=g.ingest('example.txt',Buffer.from('first\fsecond'),{synthetic:true})
  g.commit([
    {kind:'context',data:{purpose:'Unit trial'}},
    {...record('fact'),basis:[{graph:'lab',id:'parent',version:1}]},
    record('summary','Idea'),link('summary','fact')
  ])
  assert.deepEqual(await json('/graphs'),['lab','notes'])
  const metadata=join(root,'notes','graph.json')
  unlinkSync(metadata)
  const view=await json<GraphView>('/graphs/notes')
  assert.equal(view.name,'notes')
  assert.equal(view.head,g.head)
  assert.deepEqual(view.context,g.context)
  assert.deepEqual(view.manifest,g.manifest)
  assert.deepEqual(view.records,g.records)
  assert.deepEqual(view.links,g.links)
  assert.deepEqual(view.files,g.files)
  assert.deepEqual(view.stale,[])
  assert.equal(existsSync(metadata),false)
  assert.deepEqual(await json('/graphs/notes/records/fact'),{markdown:g.markdown('fact')})
  assert.deepEqual(await json('/graphs/notes/files/'+file.id),{text:code})
  assert.deepEqual(await json('/graphs/notes/files/'+pages.id),{text:'first\fsecond'})
  for(const event of ['reject','accept'] as const){
    const actual=await json<ImpactView>('/graphs/notes/impact/fact?event='+event)
    assert.deepEqual(actual,g.impact('fact',event))
  }
  upstream.commit([record('parent')])
  assert.deepEqual((await json<GraphView>('/graphs/notes')).stale,['fact'])
  g.commit([{...record('fact'),title:'Edited'}])
  const updated=await json<GraphView>('/graphs/notes')
  assert.equal(updated.head,view.head+1)
  assert.equal(updated.records.find(r=>r.id==='fact')?.title,'Edited')
})

test('HTTP boundary rejects foreign hosts, cross-origin reads, writes and malformed resource names',async t=>{
  const {root,get,port}=await host(t)
  const g=Graph.create(join(root,'notes'),{...sample,name:'notes'})
  g.commit([record('fact')])
  assert.equal((await get('/graphs',{Host:'localhost:'+port})).status,200)
  assert.equal((await get('/graphs',{Host:'127.0.0.1.invalid:'+port})).status,403)
  assert.equal((await get('/graphs',{Origin:'https://example.invalid'})).status,403)
  assert.equal((await get('/graphs',{},'POST')).status,405)
  assert.equal((await get('/graphs/notes/impact/fact?event=delete')).status,400)
  for(const path of ['/graphs/missing','/graphs/notes/records/absent','/graphs/notes/files/fact',
    '/graphs/notes/records/fact/extra','/graphs/notes/log.jsonl','/server/index.js','/package.json']){
    assert.equal((await get(path)).status,404,path)
  }
  for(const path of ['/../server/index.js','/%2e%2e/server/index.js','//remote.invalid','/graphs/%2Fetc',
    '/graphs/%00','/graphs/%','/graphs/notes/records/..%5coutside']){
    const response=await get(path)
    assert.ok(response.status>=400&&response.status<500,path)
    assert.ok(!response.body.includes(root))
  }
  symlinkSync(join(root,'notes','log.jsonl'),join(root,'notes','unsafe'))
  const error=await get('/graphs/notes')
  assert.equal(error.status,500)
  assert.ok(!error.body.includes(root))
})

test('static assets stay inside the built explorer and reject linked directories and files',t=>{
  const dir=scratch(t),base=join(dir,'ui')
  mkdirSync(join(base,'assets'),{recursive:true})
  writeFileSync(join(base,'index.html'),'<!doctype html>')
  writeFileSync(join(base,'assets','app.js'),'export {}')
  writeFileSync(join(dir,'private.js'),'secret')
  symlinkSync(join(dir,'private.js'),join(base,'assets','unsafe.js'))
  symlinkSync(dir,join(base,'other'))
  assert.equal(asset(base,[])?.data.toString(),'<!doctype html>')
  assert.match(asset(base,['assets','app.js'])!.type,/javascript/)
  assert.equal(asset(base,['..','private.js']),undefined)
  assert.equal(asset(base,['assets','unsafe.js']),undefined)
  assert.equal(asset(base,['other','private.js']),undefined)
  assert.equal(asset(base,['missing.js']),undefined)
})
