import {lstatSync,readFileSync} from 'node:fs'
import {extname,join} from 'node:path'

const types=new Map([
  ['.html','text/html; charset=utf-8'],['.css','text/css; charset=utf-8'],
  ['.js','text/javascript; charset=utf-8'],['.woff2','font/woff2'],['.woff','font/woff'],
  ['.ico','image/x-icon'],['.png','image/png'],['.svg','image/svg+xml'],['.webp','image/webp']
])

export function asset(root:string,parts:string[]){
  const path=parts.length?parts:['index.html']
  if(!path.every(p=>/^[\w-][\w.-]*$/.test(p)))return
  const type=types.get(extname(path.at(-1)!))
  if(!type)return
  // Check every component without following a linked parent into another tree.
  let file=root
  for(const part of path){
    if(!lstatSync(file,{throwIfNoEntry:false})?.isDirectory())return
    file=join(file,part)
  }
  if(lstatSync(file,{throwIfNoEntry:false})?.isFile())return {type,data:readFileSync(file)}
}
