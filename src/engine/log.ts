import {closeSync,existsSync,fsyncSync,ftruncateSync,lstatSync,mkdirSync,openSync,
  readFileSync,readdirSync,renameSync,rmdirSync,unlinkSync,writeFileSync,writeSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {basename,dirname,join,resolve} from 'node:path'
import {z} from 'zod'
import {canonical,json,sha} from './codec.js'
import type {Row} from './model.js'

const hash=z.string().regex(/^[0-9a-f]{64}$/)
const header=z.strictObject({
  commit:z.int().positive(),previous:hash,body:hash,count:z.int().positive(),
  author:z.string().trim().min(1),at:z.iso.datetime({offset:true}),key:z.string().min(1).optional(),
  intent:hash.optional(),edits:z.record(z.string(),hash).optional(),seal:hash
})
export type Stamp=z.infer<typeof header>
export type Tip={head:number,previous:string,offset:number,size:number}
export const empty:Tip={head:0,previous:'0'.repeat(64),offset:0,size:0}
const code=(e:unknown)=>(e as NodeJS.ErrnoException).code
export function safe(path:string){
  const stat=lstatSync(path,{throwIfNoEntry:false})
  if(stat?.isSymbolicLink())throw Error('Graph symlink rejected: '+basename(path))
  if(stat&&!stat.isDirectory()&&!stat.isFile())throw Error('Not a regular file')
  return stat
}
export function inspect(dir:string){
  if(!safe(dir)?.isDirectory())throw Error('Missing graph directory')
  for(const item of readdirSync(dir,{recursive:true,withFileTypes:true})){
    if(item.isSymbolicLink()||(!item.isFile()&&!item.isDirectory()))throw Error('Graph symlink or special file rejected')
  }
}

// Ownership is a distinct entry per contender. A delayed cleanup can unlink
// only its own token. rmdir never removes an occupied successor directory.
export function locked<T>(dir:string,work:()=>T):T{
  const locks=join(dir,'.lock')
  const mine=process.pid+'-'+randomUUID()
  const token=join(locks,mine)
  safe(dir)
  safe(locks)
  mkdirSync(locks,{recursive:true})
  writeFileSync(token,'',{flag:'wx'})
  try{
    for(const owner of readdirSync(locks)){
      if(owner===mine)continue
      const pid=Number(owner.split('-')[0])
      if(!Number.isSafeInteger(pid)||pid<=0)throw Error('Unexpected lock owner')
      try{process.kill(pid,0)}catch(e){
        if(code(e)!=='ESRCH')throw e
        try{unlinkSync(join(locks,owner))}catch(e){if(code(e)!=='ENOENT')throw e}
        continue
      }
      throw Error('Another writer is active')
    }
    return work()
  }finally{
    unlinkSync(token)
    try{rmdirSync(locks)}catch(e){if(!['ENOENT','ENOTEMPTY','EEXIST'].includes(code(e)??''))throw e}
  }
}

export function atomic(dir:string,relative:string,value:string|Uint8Array,flush=false){
  const target=resolve(dir,relative)
  if(!target.startsWith(resolve(dir)+'/')||relative.startsWith('/')||relative.split('/').includes('..'))
    throw Error('Unsafe graph path')
  safe(dir)
  let parent=dir
  for(const segment of relative.split('/').slice(0,-1)){
    parent=join(parent,segment)
    if(!safe(parent))mkdirSync(parent)
  }
  safe(target)
  const temp=join(dir,'.lock',process.pid+'-'+randomUUID())
  writeFileSync(temp,value,{flag:'wx',flush})
  try{renameSync(temp,target)}finally{if(existsSync(temp))unlinkSync(temp)}
}

export function readLog(dir:string,consume?:(stamp:Stamp,rows:unknown[])=>void,asOf?:number):Tip{
  const file=join(dir,'log.jsonl')
  safe(file)
  const raw=readFileSync(file)
  const lines=raw.toString('utf8').split('\n')
  const tip={...empty,size:raw.length}
  let i=0
  while(i<lines.length-1 && tip.head!==asOf){
    const first=i
    let stamp:Stamp,body:string
    try{
      stamp=header.parse(json(lines[i++]))
      const {seal,...unsigned}=stamp
      if(seal!==sha(canonical(unsigned))||canonical(stamp)!==lines[first]||
        stamp.commit!==tip.head+1||stamp.previous!==tip.previous||i+stamp.count>=lines.length)
        throw Error('header')
      body=lines.slice(i,i+stamp.count).join('\n')+'\n'
      if(sha(body)!==stamp.body)throw Error('body')
    }catch{
      if(lines.slice(first+1,-1).some(s=>s.startsWith('{"at":')&&s.includes('"commit":')))
        throw Error('Log integrity failure at block '+(tip.head+1))
      break
    }
    const rows=lines.slice(i,i+stamp.count).map(json)
    consume?.(stamp,rows)
    const block=lines[first]+'\n'+body
    tip.offset+=Buffer.byteLength(block)
    tip.previous=sha(block)
    tip.head++
    i+=stamp.count
  }
  if(asOf!==undefined&&tip.head!==asOf)throw Error('Unknown commit')
  return tip
}

export function append(dir:string,tip:Tip,rows:Row[],info:Pick<Stamp,'author'|'at'|'key'|'intent'|'edits'>){
  const path=join(dir,'log.jsonl')
  const size=safe(path)?.size??0
  if(size!==tip.size)throw Error('Stale writer, reopen the graph')
  const body=rows.map(canonical).join('\n')+'\n'
  const unsigned={...info,commit:tip.head+1,previous:tip.previous,body:sha(body),count:rows.length}
  const stamp=header.parse({...unsigned,seal:sha(canonical(unsigned))})
  const block=Buffer.from(canonical(stamp)+'\n'+body)
  const fd=openSync(path,'a')
  try{
    if(size!==tip.offset)ftruncateSync(fd,tip.offset)
    if(writeSync(fd,block)!==block.length)throw Error('Short log write')
    fsyncSync(fd)
  }finally{closeSync(fd)}
  const offset=tip.offset+block.length
  return {head:stamp.commit,offset,size:offset,previous:sha(block)}
}
