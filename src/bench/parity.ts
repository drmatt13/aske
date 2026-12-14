import {controls} from './protocol.js'
import {vectorize,flat,lexical} from './controls.js'

// Exact ID from the task. Probe the common read operation separately from
// capabilities such as killing a writer or inspecting a browser layout.
export function parity(records:{id:string,text:string}[],target:string){
  const docs=records.map(r=>r.id+' '+r.text)
  return controls.map(arm=>{
    const start=performance.now()
    let lookup:()=>number=()=>-1,bytes=0
    if(arm==='keyed'){
      const table=new Map(records.map((r,i)=>[r.id,i]))
      bytes=Buffer.byteLength(JSON.stringify(Object.fromEntries(records.map(r=>[r.id,r.text]))))
      lookup=()=>table.get(target)??-1
    }
    if(arm==='markdown'){
      const search=lexical(docs)
      bytes=Buffer.byteLength(docs.map(d=>'# '+d).join('\n\n'))
      lookup=()=>search(target).find(i=>records[i].id===target)??-1
    }
    if(arm==='flat'){
      const vectors=docs.map(vectorize),search=flat(vectors)
      bytes=Buffer.byteLength(JSON.stringify(records))+vectors.reduce((n,v)=>n+v.byteLength,0)
      lookup=()=>search(vectorize(target),-1,i=>records[i].id===target)[0]??-1
    }
    const ready=performance.now()
    const found=records[lookup()]
    return {arm,bytes,hits:Number(found?.id===target),setupMs:ready-start,lookupMs:performance.now()-ready}
  })
}
