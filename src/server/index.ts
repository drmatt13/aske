import {createServer,type IncomingMessage,type Server,type ServerResponse} from 'node:http'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Graph} from '../engine/graph.js'
import {address,list} from '../engine/workspace.js'
import {asset} from './assets.js'
import type {GraphView} from './types.js'
import {planeView} from './planes.js'

const app=fileURLToPath(new URL('../explorer-app',import.meta.url))
const csp=[
  "default-src 'none'","script-src 'self'","connect-src 'self'",
  "style-src 'self' 'unsafe-inline'","font-src 'self' data:","img-src 'self' data: blob:",
  "base-uri 'none'","form-action 'none'","frame-ancestors 'none'"
].join('; ')

class RequestError extends Error {
  constructor(readonly status:number,message:string){super(message)}
}

function api(root:string,parts:string[],query:URLSearchParams){
  const [,name,resource,id]=parts
  const names=list(root)
  if(parts.length===1)return names
  if(!names.includes(name))throw new RequestError(404,'Graph not found')

  // A fresh, read-only graph per request. Pin each peer once while checking
  // a view, including when several records depend on the same peer.
  const g=Graph.open(address(root,name),{repair:false})
  if(parts.length===2){
    const peers=new Map<string,Graph>()
    const openPeer=(peer:string)=>{
      if(!names.includes(peer))return
      if(!peers.has(peer))peers.set(peer,Graph.open(address(root,peer),{repair:false}))
      return peers.get(peer)
    }
    const stale=g.stale(openPeer)
    return {name,head:g.head,manifest:g.manifest,context:g.context,records:g.records,links:g.links,
      files:g.files,stale:stale.map(r=>r.id),area:planeView(g,openPeer)} satisfies GraphView
  }
  if(parts.length===4){
    const row=g.get(id)
    if(resource==='records'&&row?.kind==='record')return {markdown:g.markdown(id)}
    if(resource==='files'&&row?.kind==='file')return {text:g.pages(row).join('\f')}
    if(resource==='impact'&&row?.kind==='record'){
      const event=query.get('event')??'reject'
      if(query.getAll('event').length>1||(event!=='accept'&&event!=='reject'))
        throw new RequestError(400,'Expected one event, accept or reject')
      return g.impact(id,event)
    }
  }
  throw new RequestError(404,'Resource not found')
}

function requestPath(req:IncomingMessage){
  const port=req.socket.localPort,host=req.headers.host?.toLowerCase()
  const local=['127.0.0.1','localhost'].some(h=>host===h+':'+port||(port===80&&host===h))
  if(!local||req.headersDistinct.host?.length!==1||
      (req.headers.origin!==undefined&&req.headers.origin!=='http://'+host))
    throw new RequestError(403,'Local requests only')
  if(req.method!=='GET')throw new RequestError(405,'Only GET is supported')
  const [path,rawQuery]=(req.url??'').split('?',2)
  if(!path.startsWith('/'))throw new RequestError(400,'Invalid request path')
  const parts=path==='/'?[]:path.slice(1).split('/').map(p=>{
    let value:string
    try{value=decodeURIComponent(p)}catch{throw new RequestError(400,'Invalid URL encoding')}
    if(!/^[\w-][\w.-]*$/.test(value))throw new RequestError(400,'Invalid request path')
    return value
  })
  return {parts,query:new URLSearchParams(rawQuery)}
}

function respond(root:string,req:IncomingMessage,res:ServerResponse){
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Content-Security-Policy',csp)
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Type','application/json; charset=utf-8')
  try{
    const {parts,query}=requestPath(req)
    if(parts[0]==='graphs'){
      res.end(JSON.stringify(api(root,parts,query)))
      return
    }
    const file=asset(app,parts)
    if(!file)throw new RequestError(404,'Explorer resource not found')
    res.setHeader('Content-Type',file.type)
    res.end(file.data)
  }catch(error){
    const failure=error instanceof RequestError?error:new RequestError(500,'Unable to read the local graph or explorer')
    res.statusCode=failure.status
    if(failure.status===405)res.setHeader('Allow','GET')
    res.end(JSON.stringify({error:failure.message}))
  }
}

export async function serve(root:string,port=4590):Promise<Server>{
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid explorer port')
  const dir=resolve(root)
  const server=createServer((req,res)=>respond(dir,req,res))
  server.listen({port,host:'127.0.0.1'})
  await once(server,'listening')
  return server
}
