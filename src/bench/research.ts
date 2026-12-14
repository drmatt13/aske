import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Exact,Graph,type Pin,preset} from '../index.js'

type Input={role:'input'|'stage'|'result',id:string,version:number,text:string,basis:Pin[],
  data?:unknown,signal?:string,horizon?:string,regime?:string}
type Dependency={from:string,to:string,kind:'validity'|'none'}
const types={input:'Observation',stage:'Methodology',result:'Finding'}

function research(){
  const root=mkdtempSync(join(tmpdir(),'aske-research-'))
  const g=Graph.create(join(root,'trial'),preset('research','trial'))
  return {g,close:()=>rmSync(root,{recursive:true,force:true})}
}

export function b6({nodes,links}:{nodes:Input[],links:Dependency[]}){
  const {g,close}=research()
  const revision=({id,version,text,role,basis,...fields}:Input)=>({
    kind:'record',type:types[role],id,version,title:text,basis,fields
  })
  g.commit([...nodes.map(revision),...links.map(({from,to,kind})=>({
    kind:'link',type:kind==='validity'?'DERIVED_FROM':'CORRELATED_WITH',from:to,to:from
  }))])
  return {
    change(node:Input){
      const affected=g.impact(node.id,'reject').hits
      g.commit([revision(node)])
      return new Set([...affected,...g.stale()].map(h=>h.id))
    },
    get(id:string){
      const row=g.get(id)
      if(row?.kind!=='record')throw Error('Unknown history ID')
      return row.title
    },
    close
  }
}

type Conditions={signal:string,horizon:string,regime:string}
type History=Conditions&{id:string,text:string,failed:boolean,code:string,vector:Float32Array}

// The experiment supplies one vector per history item. Index only these
// records, excluding code chunks from the shared inference budget.
export async function b3({history}:{history:History[]}){
  const {g,close}=research()
  g.commit(history.map(({id,text,failed,code,vector,...fields})=>{
    const f=g.ingest(id+'.py',Buffer.from(code),{language:'python',synthetic:true})
    return {kind:'record',id,type:'Experiment',title:text,
      fields:{...fields,outcome:failed?'failed':'retained'},
      sources:[g.line(f.id,1,3)],basis:[{id:f.id,version:f.version}]}
  }))
  const store=new Exact()
  await store.build(history.map(r=>r.id),history.map(r=>r.vector))
  const index=g.index
  return {
    code(id:string){
      const r=g.get(id)
      if(r?.kind!=='record')throw Error('Unknown trial')
      return g.resolve(r.sources[0])
    },
    async lookup({vector,floor,horizon,regime}:Conditions&{floor:number,vector:Float32Array}){
      const options={kind:'record' as const,limit:1,fields:{horizon,regime}}
      const ranked=await store.search(vector,1,index.matches(options))
      return index.hits(ranked.filter(h=>h.score>=floor),options)[0]?.id??null
    },
    close
  }
}
