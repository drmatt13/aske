import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {reader} from './acceptance.js'
import {vectorize} from './controls.js'
import {walking} from './walking.js'

test('bounded walking uses real files, separate evidence and answer grades, and only discovered IDs',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'aske-walk-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let embedded=0,asked=0
  const result=await walking(dir,'walking-smoke',async texts=>{
    embedded+=texts.length
    return {vectors:texts.map(s=>Array.from(vectorize(s))),tokens:texts.length,batches:1}
  },async(prompt,limit)=>{
    asked++
    assert.equal(limit,160)
    const start=prompt.match(/Starting at (item-[0-9a-f]{12})/)![1]
    const entries=[...prompt.matchAll(/^# (item-[0-9a-f]{12})\nCode = ([0-9a-f]{12})\nNext = (\S+)$/gm)]
    const last=entries.at(-1)
    const next=last?last[3]:start
    // Purposely decline answers on non-tool packets. This tests whether a
    // retrieval success is counted independently from a reader failure.
    const response=prompt.includes(reader.tool)&&next!=='none'?{open:next}:
      {answer:next==='none'?last?.[2]:null}
    return {answer:JSON.stringify(response),input:Math.ceil(Buffer.byteLength(prompt)/3),generated:16}
  })
  assert.equal(result.trials.length,32)
  assert.equal(embedded,28)
  assert.equal(asked,46)
  assert.equal(result.summary.tool.correct,4)
  assert.equal(result.summary.tool.complete,4)
  assert.equal(result.summary.keyed.complete,4)
  assert.equal(result.summary.keyed.correct,0)
  assert.equal(result.summary.none.complete,0)
  assert.equal(result.summary.none.correct,0)
  assert.equal(result.summary.markdown.complete,4)
  assert.equal(result.summary.flat.complete,4)
  assert.equal(result.summary.sdk.complete,4)
  assert.equal(result.summary.files.complete,4)
  for(const row of result.trials){
    assert.ok(row.input+row.generated<=8192)
    assert.equal(row.trace.length,row.calls)
    assert.ok(row.calls<=5)
    if(row.arm==='files'){
      assert.equal(row.opened.length,row.hops+1)
      assert.equal(row.calls,1)
      assert.match(row.initial,/<!-- aske:/)
      assert.match(row.initial,/\nlinks: \[/)
    }
    if(row.arm==='tool'){
      assert.equal(row.initial,row.start)
      assert.equal(row.opened.length,row.hops+1)
      assert.ok(row.opened.length<=4)
      assert.equal(row.calls,row.hops+2)
      for(const body of row.excerpts)assert.match(body,/^# item-[a-f0-9]+\nCode = [a-f0-9]+\nNext = \S+$/)
    }
    if(row.arm==='sdk')assert.ok(JSON.parse(row.initial).items.every((i:{kind:string})=>i.kind==='record'))
    if(row.arm==='chunks'){
      const packet=JSON.parse(row.initial)
      assert.ok(packet.items.length>0&&packet.items.length<=3)
      assert.ok(packet.items.every((i:{kind:string})=>i.kind==='chunk'))
      if(row.hops===3)assert.equal(row.complete,false)
    }
  }
  assert.deepEqual(readdirSync(dir),[])
})
