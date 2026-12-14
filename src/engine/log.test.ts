import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appendFileSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {readLog,append,locked,empty} from './log.js'
test('single writer, sealed headers, corrupted final body and rejected stale write',t=>{
  const dir=mkdtempSync(join(tmpdir(),'aske-log-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'log.jsonl')
  const data={kind:'context' as const,version:1,data:{title:'é'}}
  const opts={author:'tester',at:new Date().toISOString()}
  const first=locked(dir,()=>{
    assert.throws(()=>locked(dir,()=>{}))
    return append(dir,empty,[data],opts)
  })
  const one=readFileSync(file,'utf8')
  appendFileSync(file,one.slice(0,14))
  assert.equal(readLog(dir).head,1)
  assert.throws(()=>append(dir,first,[data],opts))
  const second=append(dir,readLog(dir),[{...data,version:2}],opts)
  assert.equal(second.head,2)
  const two=readFileSync(file,'utf8')
  writeFileSync(file,one+two.slice(one.length).replace('é','x'))
  assert.equal(readLog(dir).head,1)
  writeFileSync(file,two.replace('"tester"','"stranger"'))
  assert.throws(()=>readLog(dir),/integrity/i)
})
