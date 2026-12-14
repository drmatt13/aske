// Frozen generators and adjudication. Engine and host adapters are deliberately separate.
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export const presets = ['case','research','software','ml','biomedical','business','investigation']
export const controls = ['none','markdown','flat','keyed'] as const
export const demo = [
  {key:'oj',records:112,links:133,documents:15,active:68,reach:1.3},
  {key:'faxon',records:90,links:140,documents:8,active:58,reach:1.2}
]
export const origin = 'docrec-glove-rockingham'
export const calibration = [31,25,9,9,9,8]
export const crashPoints = ['before','during','after'] as const
export const b0 = ['oldOrNew','retryOnce','concurrentRead','replay','regenerate','copy','dedupFile',
  'linkV2','rename','paths','symlinks','noClutter','staleMarkdown','corruption','oj','faxon']
export const b8 = ['create','ingest','walk','stale','render','entities','execution','noEngineChange']
export const b9 = ['picker','levels','files','execution','entities','edgeStyles','labels','affected',
  'orbit','search','stale','impact','keyboard','markdown','loading','empty','error','success',
  'console','promotions']
export function gradeChecks(keys:string[], checks:Record<string,boolean>){
  return {pass:keys.every(k=>checks[k]===true),failed:keys.filter(k=>checks[k]!==true)}
}
export function roundTrip(source:unknown,exported:unknown){
  assert.deepStrictEqual(exported,source)
  return true
}
export function meanReach(destinations:string[][]){
  return destinations.reduce((n,d)=>n+new Set(d).size,0)/destinations.length
}
export function gradeImpact(counts:number[], means:number[], suppressed:number){
  return {ablation:calibration.map((v,i)=>counts[i]===v), means:demo.map((d,i)=>+means[i].toFixed(1)===d.reach), suppression:suppressed===1}
}

const key=(s:string)=>createHash('sha256').update(s).digest('hex').slice(0,12)
export const sizes = [[1000,1000],[10000,2000],[50000,2000],[100000,10000]] as const
export function scale(n:number,seed:string) {
  const item=(i:number)=>'Section '+key(seed+'s'+i)+' records bench-'+i+' in trial '+key(seed+i)+'.'
  return {source:Array.from({length:n},(_,i)=>item(i)).join('\n\n'),
    records:(count:number)=>Array.from({length:count},(_,i)=>({id:'entry-'+i,title:'Entry '+key(seed+i),text:item(i)})),
    queries:Array.from({length:40},(_,i)=>key(seed+'s'+Math.floor((i+.5)*n/40)))}
}
export function gradeScale(ms:number[],openMs:number,n:number){
  const sorted = ms.slice().sort((a,b)=>a-b)
  const p95 = sorted[Math.ceil(ms.length*.95)-1]
  return {p50:sorted[Math.ceil(ms.length*.5)-1],p95,openMs,pass:p95<50&&(n!==50000||openMs<2000)}
}

export const cases = [
  ['horticulture','Harvest','Prediction','Sample','Page','Orchard','Inspection'],
  ['music','Concert','Arrangement','Rehearsal','Score','Venue','Booking'],
  ['software','Requirement','Design','Test','Code','Service','Change'],
  ['machine learning','Question','Comparison','Run','Config','Model','Plan'],
  ['biomedical','Objective','Mechanism','Observation','Extract','Gene','Protocol'],
  ['business','Goal','Risk','Metric','Contract','Market','Initiative'],
  ['investigation','Requirement','Lead','Report','Transcript','Location','Tasking']
]
export function authorPrompt(c:string[]){
  return 'Write one ASKĒ preset JSON object for '+c[0]+'. Use '+c.slice(1,5).join(', ')+
  ' as the four record types in order from top to bottom, '+c[5]+' as an entity and '+c[6]+
  ' for execution. A '+c[2]+' DEPENDS_ON a '+c[3]+'. Return only the JSON object.'
}
type Shape={levels?:{types:string[]}[],entities?:string[],execution?:string[],links?:Record<string,{channel:string,reliance:string}>}
export function gradeAuthor(valid:boolean,m:Shape,c:string[]){
  return valid && c.slice(1,5).every((t,i)=>m.levels?.[i]?.types.includes(t)) &&
    !!m.entities?.includes(c[5]) && !!m.execution?.includes(c[6]) &&
    m.links?.DEPENDS_ON?.channel==='validity' && m.links.DEPENDS_ON.reliance==='from'
}

export function workload(seed:string){
  return Array.from({length:4},(_,i)=>{
    const id=(j:number)=>'item-'+key(seed+'/'+i+'/'+j)
    const chain=Array.from({length:3+i%2},(_,j)=>id(j))
    const facts=chain.map((r,j)=>({id:r,code:key(seed+'answer'+r),next:chain[j+1]}))
    return {chain,facts,question:'Starting at '+chain[0]+', what is the code at the end of the dependency chain?'}
  })
}
export function gradeWalk(gold:string[],seen:string[],answer:string){
  return {complete:gold.every(code=>seen.includes(code)),correct:answer===gold.at(-1)}
}

export function fixture(seed:string){
  const suffix=key(seed)
  return {name:'trial-'+suffix,source:'Intake '+suffix+'\n\nSecond line, café.\n',
    ids:['extract','datum','interpretation','goal','entity','work'].map(id=>id+'-'+suffix),
    invalid:['..','../escape','/absolute','\\absolute','a/b','a\\b','a%2fb','.', ''],
    rename:(name:string)=>'R'+key(name+suffix),
    update:'Corrected '+key(suffix)}
}
export function browser(split:'dev'|'confirmation'){
  return split==='dev'?[[1440,900],[390,844]]:[[1280,800],[375,812]]
}
type Arc={from:string,to:string,channel:string,reliance:string}
export function ablate(start:string,links:Arc[],level:Map<string,number>,other=2){
  // Live accepted subgraph only. Last step suppresses notification, not traversal.
  return Array.from({length:6},(_,gate)=>{
    const arcs=links.flatMap(l=>[l,{...l,from:l.to,to:l.from,reliance:l.reliance==='from'?'to':l.reliance==='to'?'from':l.reliance}])
      .filter(a=> (gate<1||a.channel!=='none') && (gate<2||a.reliance==='to'||a.reliance==='both')
        && (gate<3 || level.get(a.to)!<=level.get(a.from)!))
    const queue=[{id:start,depth:0}], seen=new Set([start]), notify=new Set<string>()
    for (const p of queue) {
      if(p.depth>=3)continue
      for(const a of arcs.filter(e=>e.from===p.id)){
        if(!seen.has(a.to)){seen.add(a.to); queue.push({id:a.to,depth:p.depth+1})}
        if(a.to===start)continue
        const supports=new Set(arcs.filter(e=>e.to===a.to&&e.channel==='support').map(e=>e.from))
        if(gate<5||a.channel!=='support'||supports.size<=other)notify.add(a.to)
      }
    }
    return notify.size
  })
}

export function density(seed:string) {
  const nodes = Array.from({length:100},(_,i)=>({id:'node-'+i,level:1+(i%4)}))
  const edges=new Map<string,Arc>()
  for(let i=0;edges.size<590;i++){
    const draw=(x:string)=>parseInt(key(seed+i+x).slice(0,6),16)%100
    const from=nodes[draw('a')].id,to=nodes[draw('b')].id
    if(from!==to)edges.set(from+'_'+to,{from,to,channel:'validity',reliance:'to'})
  }
  return {nodes,edges:[...edges.values()]}
}
