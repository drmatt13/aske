import {readFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {Graph} from './graph.js'
import {safe} from './log.js'
import {json,manifest,slug} from './model.js'

export function address(root:string,id:string){
  const dir=resolve(root,slug.parse(id))
  safe(root)
  safe(dir)
  return dir
}
export function preset(id:string,name:string){
  const url=new URL('../presets/'+slug.parse(id)+'.json',import.meta.url)
  return named(json(readFileSync(url,'utf8')),name)
}
export function named(value:unknown,name:string){
  return manifest.parse({...manifest.parse(value),name})
}
export function list(root:string){
  if(!safe(root))return []
  return readdirSync(root,{withFileTypes:true})
    .filter(e=>e.isDirectory()&&slug.safeParse(e.name).success&&safe(join(root,e.name,'log.jsonl'))?.isFile())
    .map(e=>e.name).sort()
}
export function workspace(root:string){
  const opened=new Map<string,Graph>()
  const open=(name:string)=>{
    if(!opened.has(name))opened.set(name,Graph.open(address(root,name)))
    return opened.get(name)!
  }
  const peer=(id:string)=>safe(join(address(root,id),'log.jsonl'))?open(id):undefined
  return {open,peer,list:()=>list(root)}
}
