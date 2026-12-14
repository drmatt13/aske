import type {GraphView,ImpactView} from '../server/types.js'
import type {RecordRow,Link,Manifest} from '../engine/model.js'
import type {SourceFile} from '../engine/sources.js'

export type Style='support'|'validity'|'contest'|'none'|'load'
export type Entry={id:string,type:string,label:string,band:number,stale:boolean,record?:RecordRow,file?:SourceFile}
export type Edge={id:string,from:string,to:string,type:string,style:Style,reliance:'both'|'from'|'to'|'none',link?:Link}
export type Indexed=ReturnType<typeof indexGraph>
export type Scope='live'|'all'|'stale'
export function relationshipLabel(m:Manifest,e:Edge,id:string){
  if(!e.link)return displayType(e.type)
  const label=m.links[e.type].labels[e.from===id?0:1]
  return label+(e.link.status==='active'?'':' · '+e.link.status)
}
export function loadEdges(from?:string,preview?:ImpactView):Edge[]{
  if(!from||!preview)return []
  return preview.hits.filter(h=>h.channel==='load').map(({id})=>({
    id:'load:'+id,from,to:id,style:'load',type:'LOAD',reliance:'to'
  }))
}
export const title=(name:string)=>name.split('-').map(w=>w.slice(0,1).toUpperCase()+w.slice(1)).join(' ')
export const displayType=(type:string)=>type.includes('_')||type===type.toUpperCase()
  ?title(type.toLowerCase().replaceAll('_','-')):type.replace(/([a-z])([A-Z])/g,'$1 $2')
export const fileGroup=(file:SourceFile)=>{
  const ext=file.name.split('.').at(-1)!.toUpperCase()
  return file.format==='code'?file.language??'Code':ext.length>6?title(file.format):ext
}
const bandOf=(m:Manifest,type:string)=>m.execution.includes(type)?5:m.entities.includes(type)?6:
  m.levels.findIndex(b=>b.types.includes(type))

export function indexGraph(view:GraphView,scope:Scope='live'){
  const {manifest,records,files,links}=view
  const stale=new Set(view.stale)
  const nodes:Entry[]=[],edges:Edge[]=[]
  for(const r of records){
    if(scope==='live'&&(r.status!=='active'||r.rejectedAt||r.provisional))continue
    if(scope==='stale'&&!stale.has(r.id))continue
    nodes.push({record:r,id:r.id,label:r.title,type:r.type,band:bandOf(manifest,r.type),stale:stale.has(r.id)})
  }
  const pinned=new Set(nodes.flatMap(n=>n.record!.sources.map(s=>s.file)))
  for(const f of files){
    if(scope==='live'&&f.status!=='active'&&!pinned.has(f.id)||scope==='stale'&&!pinned.has(f.id))continue
    nodes.push({file:f,id:f.id,label:f.name,type:fileGroup(f),band:4,stale:false})
  }
  const byId=new Map(nodes.map(n=>[n.id,n]))
  for(const link of links){
    if(scope==='live'&&link.status!=='active'||!byId.has(link.from)||!byId.has(link.to))continue
    const spec=manifest.links[link.type]
    edges.push({link,id:link.id,from:link.from,to:link.to,type:link.type,style:spec.channel,reliance:spec.reliance})
  }
  for(const n of nodes){
    for(const [i,s] of (n.record?.sources??[]).entries())if(byId.has(s.file))
      edges.push({id:n.id+':source:'+i,from:n.id,to:s.file,type:'LOCATOR',style:'none',reliance:'none'})
    for(const p of n.record?.basis??[]){
      if(!p.graph&&!p.lineage&&byId.get(p.id)?.record&&!edges.some(e=>
        e.from===n.id&&e.to===p.id||e.to===n.id&&e.from===p.id))
        edges.push({id:n.id+':basis:'+p.id,from:n.id,to:p.id,type:'BASIS',style:'validity',reliance:'from'})
    }
  }
  const neighbors=new Map(nodes.map(n=>[n.id,[] as Edge[]]))
  for(const edge of edges){
    neighbors.get(edge.from)!.push(edge)
    neighbors.get(edge.to)!.push(edge)
  }
  return {view,nodes,byId,edges,neighbors,manifest}
}

export function search(nodes:Entry[],value:string){
  const q=value.toLowerCase().trim()
  if(!q)return nodes
  const score=(n:Entry)=>{
    const label=n.label.toLowerCase()
    if(n.id===q||label===q)return 4
    if(label.startsWith(q))return 3
    if(label.includes(q))return 2
    return [n.id,n.type,n.record?.text,n.record?.summary].some(s=>s?.toLowerCase().includes(q))?1:0
  }
  return nodes.map(n=>({n,weight:score(n)})).filter(x=>x.weight)
    .sort((a,b)=>b.weight-a.weight).map(x=>x.n)
}

export async function request<T>(path:string,signal:AbortSignal):Promise<T>{
  const response=await fetch('/graphs'+path,{signal})
  if(!response.ok)throw Error('Cannot load graph data ('+response.status+')')
  return response.json() as Promise<T>
}
