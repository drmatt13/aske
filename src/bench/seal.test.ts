import {test} from 'node:test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {collect} from './seal.js'
test('a confirmation failure leaves the run closed',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'aske-seal-'))
  try{
    writeFileSync(join(tmp,'confirmation.seed'),Buffer.alloc(32))
    await assert.rejects(collect(tmp,'test','confirmation',async()=>{throw Error('crash')}),/crash/)
    await assert.rejects(collect(tmp,'test','confirmation',async()=>1),/EEXIST/)
  }finally{rmSync(tmp,{recursive:true,force:true})}
})
