import {mkdtempSync,readFileSync,rmSync,readdirSync,cpSync,writeFileSync,symlinkSync,lstatSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Graph} from '../engine/graph.js'
import {sample,link,record} from '../engine/fixture.js'
import {address} from '../engine/workspace.js'
import {canonical,sha} from '../engine/model.js'
import {fixture,crashPoints} from './protocol.js'
import {assessStorage} from './acceptance.js'
import {killWriter} from './kill.js'
import {parity} from './parity.js'

function rejects(fn:()=>unknown){
  try{fn();return false}catch{return true}
}
function tree(dir:string){
  return readdirSync(dir,{recursive:true,encoding:'utf8'}).sort()
    .filter(n=>lstatSync(join(dir,n)).isFile()).map(n=>[n,sha(readFileSync(join(dir,n)))])
}
export async function storage(seed:string){
  const f=fixture(seed),root=mkdtempSync(join(tmpdir(),'aske-b0-')),start=performance.now()
  const [source,data,idea,goal,person,task]=f.ids
  const keys=['Extract','Datum','Idea','Goal','Entity','Work']
  const make=(name:string,rename=(k:string)=>k)=>{
    const m={...sample,name,levels:sample.levels.map(l=>({...l,types:l.types.map(rename)})),
      execution:sample.execution.map(rename),entities:sample.entities.map(rename),
      records:Object.fromEntries(keys.map(k=>[rename(k),{}])),
      links:Object.fromEntries(Object.entries(sample.links).map(([k,l])=>[rename(k),'to'in l?{...l,to:l.to.map(rename)}:l]))}
    const g=Graph.create(join(root,name),m)
    const file=g.ingest('notes.txt',Buffer.from(f.source))
    const rows=f.ids.map((id,i)=>({...record(id,rename(keys[i])),
      sources:i===0?[g.line(file.id,1,1)]:[],basis:i>0&&i<4?[{id:f.ids[i-1],version:1}]:[]}))
    const pairs=[[idea,data],[goal,idea],[task,data],[goal,task],[data,source]]
    g.commit([...rows,...pairs.map(([a,b])=>link(a,b,rename('USES'))),link(data,person,rename('NAMES'))])
    return g
  }
  try{
    const g=make(f.name)
    const before=g.head
    g.ingest('copy.txt',Buffer.from(f.source))
    const after=g.head
    g.commit([link(idea,data)])
    const links=g.links.filter(l=>l.from===idea&&l.to===data).map(l=>l.version)
    const walks=(g:Graph)=>g.live.flatMap(r=>['accept','reject'].map(event=>{
      const {hits,suppressed}=g.impact(r.id,event as 'accept'|'reject')
      return [...hits,...suppressed].map(h=>[h.id,h.channel,h.depth,h.causes.map(c=>c.records)])
    }))
    const renamed=walks(make('renamed',f.rename))
    const kills=[]
    for(const point of crashPoints){
      const dir=join(root,point)
      cpSync(g.dir,dir,{recursive:true})
      const write=[{...record(data),title:f.update}]
      const script=`const {Graph}=await import('${new URL('../engine/graph.js',import.meta.url).href}')
        Graph.open(${JSON.stringify(dir)}).commit(${JSON.stringify(write)},{key:'once'})`
      const during=await killWriter(point,script,()=>Graph.open(dir).head-g.head)
      const next=Graph.open(dir),delta=next.head-g.head
      next.commit(write,{key:'once'})
      next.commit(write,{key:'once'})
      const retry=Graph.open(dir).head-g.head
      const occurrences=readFileSync(join(dir,'log.jsonl'),'utf8').split('"key":"once"').length-1
      kills.push({point,during,delta,retry,occurrences})
    }
    g.commit([{...record(data),title:f.update}])
    const state=(x:Graph)=>sha(canonical([x.head,x.manifest,x.records,x.links,x.files]))
    const outcome=(x:Graph)=>[x.search('Intake',{kind:'chunk'}),x.search(idea),x.impact(source),x.stale()]
    const original=sha(canonical(tree(join(g.dir,'records'))))
    const dest=join(root,'copy')
    cpSync(g.dir,dest,{recursive:true})
    rmSync(join(dest,'records'),{recursive:true})
    const reopen=Graph.open(dest)
    const rebuilt=sha(canonical(tree(join(dest,'records'))))
    const symlinksRejected=['fake','records/jump'].map(p=>{
      const path=join(dest,p)
      symlinkSync(join(g.dir,'log.jsonl'),path)
      try{return rejects(()=>Graph.open(dest))}finally{rmSync(path)}
    })
    const log=join(dest,'log.jsonl')
    writeFileSync(log,readFileSync(log,'utf8').replace(f.name,'damaged'))
    const checks={kills,live:state(g),replayed:state(reopen),original,rebuilt,outcomes:outcome(g),copy:outcome(reopen),
      before,after,links,walks:walks(g),renamed,pathsRejected:f.invalid.map(bad=>rejects(()=>address(root,bad))),
      symlinksRejected,staleFile:readFileSync(join(g.dir,'records/Idea',idea+'.md'),'utf8'),
      items:readdirSync(g.dir),emptyDirs:readdirSync(g.dir,{recursive:true,encoding:'utf8'}).filter(n=>{
        const p=join(g.dir,n)
        return lstatSync(p).isDirectory()&&!readdirSync(p).length
      }),corruptThrows:rejects(()=>Graph.open(dest))}
    return {pass:assessStorage(checks),checks,elapsed:performance.now()-start,
      controls:parity(g.records.map(r=>({id:r.id,text:r.title})),idea)}
  }finally{rmSync(root,{recursive:true,force:true})}
}
