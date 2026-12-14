import {z} from 'zod'
import {fingerprint,type EmbedPlugin} from '../../engine/vectors.js'
import type {Embedding} from '../../engine/model.js'

const endpoint='http://127.0.0.1:21478/api/'
const model='qwen3-embedding:0.6b'
const dimensions=1024

async function request(path:'tags'|'embed',signal:AbortSignal,input?:string[]){
  const response=await fetch(endpoint+path,{
    signal:AbortSignal.any([signal,AbortSignal.timeout(120_000)]),redirect:'error',
    ...(input?{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,input,truncate:false})}:{})
  })
  if(!response.ok)throw Error('Local Ollama '+path+' returned HTTP '+response.status)
  return response.json()
}

async function digest(signal:AbortSignal){
  const tags=z.object({models:z.array(z.object({name:z.string(),digest:z.string()}))})
    .parse(await request('tags',signal))
  const value=tags.models.find(m=>m.name===model)?.digest
  if(!value||!/^(sha256:)?[0-9a-f]{64}$/.test(value))throw Error('Missing local model or digest for '+model)
  return 'sha256:'+value.replace(/^sha256:/,'')
}

/** The graph cannot select a remote endpoint or instruct Ollama to pull a model. */
export async function ollama(signal:AbortSignal=new AbortController().signal):Promise<EmbedPlugin>{
  const pin:Embedding=Object.freeze({plugin:'ollama',model,digest:await digest(signal),dimensions,metric:'cos',input:'plain'})
  const check=async(s:AbortSignal)=>{
    if(await digest(s)!==pin.digest)throw Error('Ollama model digest changed')
  }
  return {
    id:pin.plugin,pin,fingerprint:()=>fingerprint(pin),
    async embed(texts,_kind,s){
      await check(s)
      const vectors:Float32Array[]=[]
      for(let offset=0;offset<texts.length;offset+=32){
        const batch=texts.slice(offset,offset+32)
        const data=z.object({embeddings:z.array(z.array(z.number()).length(dimensions)).length(batch.length)})
          .parse(await request('embed',s,batch))
        for(const vector of data.embeddings)vectors.push(Float32Array.from(vector))
      }
      await check(s)
      return vectors
    }
  }
}
