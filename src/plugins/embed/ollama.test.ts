import test from 'node:test'
import assert from 'node:assert/strict'
import {ollama} from './ollama.js'
import {fingerprint} from '../../engine/vectors.js'

test('mocked loopback transport pins model digest and sends only plain inputs',async t=>{
  const model='qwen3-embedding:0.6b'
  let digest='a'.repeat(64),embedded=0
  const input=['Measure a span',' unchanged text \n']
  t.mock.method(globalThis,'fetch',async(url:string,options:RequestInit)=>{
    assert.equal(options.redirect,'error')
    assert.ok(options.signal)
    if(url==='http://127.0.0.1:21478/api/tags')return Response.json({models:[{name:model,digest}]})
    assert.equal(url,'http://127.0.0.1:21478/api/embed')
    const body=JSON.parse(String(options.body))
    assert.equal(body.model,model)
    assert.deepEqual(body.input,input)
    embedded++
    return Response.json({embeddings:input.map(()=>Array(1024).fill(.25))})
  })
  const plugin=await ollama()
  assert.deepEqual(plugin.pin,{plugin:'ollama',model,digest:'sha256:'+digest,dimensions:1024,input:'plain',metric:'cos'})
  assert.equal(plugin.fingerprint(),fingerprint(plugin.pin))
  const vectors=await plugin.embed(input,'query',new AbortController().signal)
  assert.ok(vectors.every(v=>v instanceof Float32Array&&v.length===1024))
  digest='b'.repeat(64)
  await assert.rejects(plugin.embed(input,'document',new AbortController().signal),/digest/i)
  assert.equal(embedded,1)
})
