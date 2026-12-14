import {createHash} from 'node:crypto'

export function sha(input:string|Uint8Array){
  return createHash('sha256').update(input).digest('hex')
}

export function canonical(input:unknown):string {
  return JSON.stringify(input,(_,item)=>{
    if(typeof item==='number'&&!Number.isFinite(item))throw Error('Non-finite number')
    if(!item||typeof item!=='object'||Array.isArray(item))return item
    return Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]]))
  })
}

export function json(raw:string):unknown {
  const parsed:unknown=JSON.parse(raw)
  const stack:Set<string>[]=[]
  for(const [token] of raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
    if(token==='{')stack.push(new Set())
    else if(token==='}')stack.pop()
    else if(token.endsWith(':')){
      const key=JSON.parse(token.slice(0,-1))
      const keys=stack.at(-1)!
      if(key==='__proto__'||keys.has(key))throw Error('Unsafe or duplicate key '+key)
      keys.add(key)
    }
  }
  return parsed
}
