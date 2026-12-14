import assert from 'node:assert/strict'
import {appendFileSync,readFileSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import { gradeScale, scale, type controls } from './protocol.js'
import { lexical, vectorize, flat } from './controls.js'

type Query=(q:string)=>number
export async function measure(trial:{commit:(i:number)=>void,query:Query,reopen:()=>Query},n:number,queries:string[]){
  const times:number[]=[],lookup:number[]=[],ids:number[]=[]
  for(let i=0;i<queries.length;i++){
    const start=performance.now()
    trial.commit(i)
    times.push(performance.now()-start)
  }
  for(const q of queries){
    const start=performance.now()
    ids.push(trial.query(q))
    lookup.push(performance.now()-start)
  }
  const start=performance.now()
  const reopened=trial.reopen()
  const elapsed=performance.now()-start
  assert.deepEqual(queries.map(reopened),ids)
  const hits=ids.filter((id,i)=>id===Math.floor((i+.5)*n/40)).length
  return {...gradeScale(times,elapsed,n),lookupP95:gradeScale(lookup,0,n).p95,hits,times,lookup}
}

// All persistent controls get exact ID writes. Record edits do not affect source ranking.
export async function storageControl(dir:string,arm:typeof controls[number],n:number,count:number,seed:string){
  const {source,records,queries}=scale(n,seed)
  if(arm==='none')return {...await measure({commit:()=>{},query:()=>-1,reopen:()=>()=>-1},n,queries),bytes:0}
  const input=join(dir,'input'),rows=join(dir,'rows'),vec=join(dir,'vec')
  const initial=records(count)
  writeFileSync(input,source,{flush:true})
  writeFileSync(rows,initial.map(r=>JSON.stringify(r)+'\n').join(''),{flush:true})
  if(arm==='flat'){
    const values=new Float32Array(n*256)
    source.split('\n\n').forEach((p,i)=>values.set(vectorize(p),i*256))
    writeFileSync(vec,values,{flush:true})
  }
  function reopen():Query {
    const current=new Map<string,unknown>()
    for(const line of readFileSync(rows,'utf8').trim().split('\n')){
      const row=JSON.parse(line)
      current.set(row.id,row)
    }
    assert.equal(current.size,count)
    const docs=readFileSync(input,'utf8').split('\n\n')
    if(arm==='markdown'){
      const search=lexical(docs)
      return q=>search(q)[0]??-1
    }
    if(arm==='keyed'){
      const table=new Map(docs.map((d,i)=>[d.split(' ')[1],i]))
      return q=>table.get(q)??-1
    }
    const bytes=readFileSync(vec)
    const index=flat(docs.map((_,i)=>new Float32Array(bytes.buffer,bytes.byteOffset+i*1024,256)))
    return q=>index(vectorize(q))[0]??-1
  }
  const commit=(i:number)=>appendFileSync(rows,JSON.stringify({...initial[i],title:'Revision '+i})+'\n',{flush:true})
  return {...await measure({commit,query:reopen(),reopen},n,queries),
    bytes:statSync(input).size+statSync(rows).size+(arm==='flat'?statSync(vec).size:0)}
}
