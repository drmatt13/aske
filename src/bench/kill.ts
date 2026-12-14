import {spawn} from 'node:child_process'
import {once} from 'node:events'
import type {crashPoints} from './protocol.js'

// Injected only into benchmark children. No production fault switches.
export async function killWriter<T>(point:typeof crashPoints[number],script:string,read:()=>T){
  const hook=`
  import io from 'node:fs'
  import {syncBuiltinESMExports} from 'node:module'
  const write=io.writeSync, flush=io.fsyncSync
  const stop=()=>{write(1,'boundary'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)}
  let log=-1
  io.writeSync=(fd,bytes,...args)=>{
    if(Buffer.isBuffer(bytes)&&bytes.subarray(0,1024).toString().includes('"commit":')){
      log=fd
      if('${point}'==='before')stop()
      if('${point}'==='during'){write(fd,bytes.subarray(0,bytes.length>>>1)); stop()}
    }
    return write(fd,bytes,...args)
  }
  io.fsyncSync=(fd)=>{flush(fd); if(fd===log && '${point}'==='after')stop()}
  syncBuiltinESMExports()
  `
  const proc=spawn(process.execPath,['--input-type=module','-e',hook+'\n'+script],{timeout:15000})
  let errors=''
  proc.stderr.on('data',d=>errors+=d)
  const exited=once(proc,'exit')
  try{
    const result=await Promise.race([once(proc.stdout,'data').then(([d])=>String(d)),exited.then(()=>null)])
    if(result!=='boundary')throw Error('Missed '+point+' '+errors)
    return read()
  }finally{
    proc.kill('SIGKILL')
    const [,signal]=await exited
    if(signal!=='SIGKILL')throw Error('Child exited unexpectedly '+errors)
  }
}
