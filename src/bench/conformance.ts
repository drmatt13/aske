import {mkdtempSync,readdirSync,readFileSync,rmSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Graph} from '../engine/graph.js'
import {preset} from '../engine/workspace.js'
import {sha} from '../engine/codec.js'
import {layout} from '../explorer/layout.js'
import {indexGraph} from '../explorer/model.js'
import {assessPreset} from './acceptance.js'
import {presets,fixture} from './protocol.js'
import {parity} from './parity.js'

function engine(){
  const url=new URL('../engine/',import.meta.url)
  return sha(readdirSync(url).filter(n=>n.endsWith('.js')).sort()
    .map(name=>name+sha(readFileSync(new URL(name,url)))).join('\n'))
}
export function conformance(seed:string){
  const hashBefore=engine(),root=mkdtempSync(join(tmpdir(),'aske-bands-'))
  try{
    return presets.map(name=>{
      const trial=fixture(seed+'-'+name)
      const [source,datum,analysis,goal,entity,work]=trial.ids
      const start=performance.now()
      const manifest=preset(name,trial.name),g=Graph.create(join(root,trial.name),manifest)
      const file=g.ingest('input.txt',Buffer.from(trial.source))
      const types=manifest.levels.map(l=>l.types[0])
      const record=(type:string,id:string,input?:string)=>({kind:'record',id,type,title:id,
        basis:input?[{id:input,version:1}]:[]})
      const link=(from:string,to:string,type='DEPENDS_ON')=>({kind:'link',from,to,type,note:'Fixture relationship'})
      g.commit([
        {...record(types[3],source,file.id),sources:[g.line(file.id,1,1)]},
        record(types[2],datum,source),record(types[1],analysis,datum),record(types[0],goal,analysis),
        record(manifest.entities[0],entity),record(manifest.execution[0],work),
        link(datum,source),link(analysis,datum),link(goal,analysis),link(work,datum),link(datum,entity,'INVOLVES')
      ])
      const walk=g.impact(datum).hits.map(h=>h.id)
      g.commit([{kind:'record',id:datum,title:trial.update}])
      const stale=g.stale().map(r=>r.id)
      const {head,records,links,files}=g
      const scene=layout(indexGraph({name,head,manifest,stale,records,links,files}),1280,800)
      const band=(i:number)=>scene.cards.filter(c=>c.band===i).flatMap(c=>c.nodes.map(n=>n.id))
      const bands=[0,1,2,3].map(i=>scene.cards.find(c=>c.band===i)!.type)
      const markdown=readFileSync(join(g.dir,'records',types[1],analysis+'.md'),'utf8')
      const observation={name,head,chunkCount:g.chunks.length,walk,stale,analysis,entity,work,types,bands,
        markdown,execution:band(5),entities:band(6),hashBefore,hashAfter:engine()}
      const pass=assessPreset(observation)
      const bytes=readdirSync(g.dir,{recursive:true,encoding:'utf8'}).reduce((n,p)=>{
        const f=statSync(join(g.dir,p))
        return n+(f.isFile()?f.size:0)
      },0)
      const ready=performance.now(),found=g.get(analysis)?.id===analysis
      return {name,pass,bytes,found,setupMs:ready-start,lookupMs:performance.now()-ready,
        controls:parity(records.map(r=>({id:r.id,text:r.title})),analysis),observation}
    })
  }finally{rmSync(root,{recursive:true,force:true})}
}
