import {test} from 'node:test'
import assert from 'node:assert/strict'
import {b2r} from './evidence.js'

test('B2R real spans stay scoped, match indexed bytes and respect the packet limit',async()=>{
  const input=(id:string)=>({id,bytes:Buffer.from(('invoice '+id+'\n\n').repeat(820))})
  const trial=b2r({files:[input('alpha'),input('beta')]},'text')
  try{
    const chunks=trial.chunks
    await trial.prepare(chunks,chunks.map(c=>Float32Array.from(c.id==='alpha'?[1,0]:[0,1])))
    const query={id:'alpha',text:'invoice and beta',vector:Float32Array.from([1,0])}
    for(const packet of [trial.pack(query),await trial.packCandidate(query)]){
      assert.ok(Buffer.byteLength(JSON.stringify(packet))<=8192)
      assert.ok(packet.items.length)
      for(const item of packet.items){
        assert.equal(item.id,'alpha')
        assert.equal(item.text,trial.documents[0].pages[0].slice(item.start,item.end))
      }
    }
    const absent=await trial.packCandidate({id:null,text:'absent',vector:Float32Array.from([-1,0])})
    assert.deepEqual(absent.items,[])
  }finally{trial.close()}
})

test('a scoped lexical match allows relative semantic ranking within that file only',async()=>{
  const contents=['basalt','quartz','chalk','copper','marble','bluestone'].join('\n\n')
  const trial=b2r({files:[{id:'index',bytes:Buffer.from(contents)}]},'text')
  try{
    await trial.prepare(trial.chunks,trial.chunks.map(c=>Float32Array.from(c.text.includes('bluestone')?[1,2]:[0,1])))
    const q={id:'index',text:'basalt',vector:Float32Array.of(1,0)}
    assert.ok((await trial.packCandidate(q)).items.some(i=>i.text.includes('bluestone')))
    assert.deepEqual((await trial.packCandidate({...q,text:'absent'})).items,[])
  }finally{trial.close()}
})
