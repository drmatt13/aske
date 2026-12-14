import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'

export async function collect<T>(dir:string,suite:string,split:'development'|'confirmation',run:(seed:string)=>Promise<T>){
  if(!/^[a-z0-9]+$/.test(suite))throw Error('invalid suite')
  const path=join(dir,'runs',suite)
  mkdirSync(path,{recursive:true})
  const trial=join(path,split==='confirmation'?split:'dev-'+Date.now())
  mkdirSync(trial)
  const seed=split==='confirmation'?createHash('sha256').update(readFileSync(join(dir,'confirmation.seed'))).update(suite).digest('hex'):'aske-v2-dev-2026'
  const start=performance.now()
  try{
    const results=await run(seed)
    writeFileSync(join(trial,'results.json'),JSON.stringify({elapsed:performance.now()-start,results})+'\n',{flag:'wx',flush:true})
    return results
  }catch(e){
    writeFileSync(join(trial,'failure.txt'),String(e))
    throw e
  }
}
