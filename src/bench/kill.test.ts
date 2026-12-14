import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync,readFileSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crashPoints } from './protocol.js'
import { killWriter } from './kill.js'
test('instrument kills separate processes at the three append boundaries',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'aske-boundaries-'))
  try {
    for(const point of crashPoints){
      const file=join(dir,point)
      const code=`import fs from 'node:fs'
      const fd=fs.openSync(${JSON.stringify(file)},'a')
      fs.writeSync(fd,Buffer.from('{"commit":1,"body":"example"}\\n'))
      fs.fsyncSync(fd)`
      const bytes=await killWriter(point,code,()=>readFileSync(file,'utf8').length)
      assert.equal(bytes,point==='before'?0:point==='during'?15:30)
    }
  }finally{rmSync(dir,{recursive:true})}
})
