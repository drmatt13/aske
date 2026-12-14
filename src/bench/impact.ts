import type {Graph} from '../engine/graph.js'
import {impact} from '../engine/impact.js'
import {level,linkId,manifest,type Manifest} from '../engine/model.js'
import {baselineWalk} from './controls.js'
import {ablate,controls,density,gradeImpact,meanReach,origin} from './protocol.js'

type Vertex=Parameters<typeof impact>[1][number]
type Edge=Parameters<typeof impact>[2][number]
type Walk=ReturnType<typeof impact>
type Arc=Parameters<typeof baselineWalk>[1][number]
const unique=(ids:string[])=>[...new Set(ids)].sort()
const destinations=(w:Walk)=>unique(w.hits.map(h=>h.id))
const elapsed=(start:number)=>performance.now()-start
const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0)

function snapshot(m:Manifest,records:Vertex[],links:Edge[]){
  const live=records.filter(v=>v.status==='active'&&!v.provisional&&!v.rejectedAt)
  const ranks=new Map(live.map(r=>[r.id,level(m,r.type)]))
  const edges=links.filter(l=>l.status==='active'&&ranks.has(l.from)&&ranks.has(l.to))
  const arcs=edges.map(({from,to,type})=>{
    const {channel,reliance}=m.links[type]
    return {from,to,channel,reliance}
  })
  if(!live.length)throw Error('No live impact origins')
  return {m,live,ranks,edges,arcs,ids:live.map(r=>r.id)}
}
type Snapshot=ReturnType<typeof snapshot>

function stats(ids:string[],lists:string[][],lookupMs:number,setupMs:number,visits:number[]){
  const breadth=lists.map(x=>x.length).sort((a,b)=>a-b)
  const at=(p:number)=>breadth[Math.ceil(p*ids.length)-1]
  return {
    origins:ids.length,mean:meanReach(lists),flags:sum(breadth),zero:breadth.filter(n=>!n).length,
    median:at(.5),p90:at(.9),max:at(1),setupMs,lookupMs,
    visits:sum(visits),peakVisits:Math.max(...visits),destinationBytes:Buffer.byteLength(JSON.stringify(lists)),
    destinations:Object.fromEntries(ids.map((id,i)=>[id,lists[i]]))
  }
}

// The frozen control exposes IDs only. Recount its adjacency reads outside
// measured time, once per expanded ID, including edges to already-seen IDs.
function controlVisits({ids,arcs,ranks}:Snapshot){
  const out=new Map<string,string[]>(ids.map(id=>[id,[]]))
  function add(a:string,b:string){
    if(ranks.get(a)&&ranks.get(b)&&ranks.get(a)!>=ranks.get(b)!)out.get(a)!.push(b)
  }
  for(const a of arcs)if(a.channel!=='none'){
    if(a.reliance==='to'||a.reliance==='both')add(a.from,a.to)
    if(a.reliance==='from'||a.reliance==='both')add(a.to,a.from)
  }
  return ids.map(id=>{
    const seen=new Set([id])
    let wave=[id],visits=0
    for(let depth=0;depth<3;depth++){
      const next=wave.flatMap(x=>out.get(x)!)
      visits+=next.length
      wave=next.filter(x=>!seen.has(x)&&seen.add(x))
    }
    return visits
  })
}

function engine(s:Snapshot,sibling:boolean){
  const m={...s.m,impact:{...s.m.impact,reject:3,sibling}}
  const start=performance.now()
  const walks=s.ids.map(id=>impact(m,s.live,s.edges,id,'reject'))
  const ms=elapsed(start)
  return {
    walks,metrics:{...stats(s.ids,walks.map(destinations),ms,0,walks.map(w=>w.visits)),
      notifications:sum(walks.map(w=>w.hits.length)),suppressed:sum(walks.map(w=>w.suppressed.length)),
      paths:sum(walks.flatMap(w=>w.hits.map(h=>h.causes.length)))}
  }
}

function indexed(s:Snapshot,graph:ReturnType<typeof stats>){
  const visits=controlVisits(s)
  return Object.fromEntries(controls.map(arm=>{
    const before=performance.now()
    const walk=baselineWalk(arm,s.arcs,s.ranks)
    const setupMs=elapsed(before)
    const start=performance.now()
    const raw=s.ids.map(walk)
    const lookupMs=elapsed(start)
    const lists=raw.map(unique)
    const metrics=stats(s.ids,lists,lookupMs,setupMs,arm==='none'?visits.map(()=>0):visits)
    const differentOrigins=s.ids.filter((id,i)=>JSON.stringify(lists[i])!==JSON.stringify(graph.destinations[id]))
    return [arm,{...metrics,differentOrigins}]
  }))
}

// These are notification counts on exposed graphs. No correctness labels
// exist for the extra sibling flags. Both support thresholds keep traversing.
export function profile(m:Manifest,records:Vertex[],links:Edge[]){
  const s=snapshot(m,records,links)
  const primary=engine(s,false),sibling=engine(s,true)
  const graph=primary.metrics
  const started=performance.now()
  const byOrigin=Object.fromEntries(s.ids.map((id,i)=>{
    const twoOther=ablate(id,s.arcs,s.ranks,2)
    const twoTotal=ablate(id,s.arcs,s.ranks,1)
    const added=sibling.metrics.destinations[id].filter(x=>!graph.destinations[id].includes(x))
    const suppressed=unique(primary.walks[i].suppressed.map(h=>h.id))
    return [id,{twoOther,twoTotal,added,suppressed}]
  }))
  const diagnosticMs=elapsed(started)
  const means=(key:'twoOther'|'twoTotal')=>sum(s.ids.map(id=>byOrigin[id][key][5]))/s.ids.length
  return {links:s.edges.length,graph,controls:indexed(s,graph),sibling:sibling.metrics,
    incrementalFlags:sum(s.ids.map(id=>byOrigin[id].added.length)),
    changedBySupport:s.ids.filter(id=>byOrigin[id].twoOther[5]!==byOrigin[id].twoTotal[5]),
    differentFromDiagnostic:s.ids.filter(id=>graph.destinations[id].length!==byOrigin[id].twoOther[5]),
    twoTotalMean:means('twoTotal'),twoOtherMean:means('twoOther'),diagnosticMs,byOrigin}
}

const ceiling={event:'reject',depth:3,visitsPerOrigin:100_000,embeddings:0,generations:0}
export function calibration(oj:Graph,faxon:Graph){
  const a=profile(oj.manifest,oj.live,oj.links),b=profile(faxon.manifest,faxon.live,faxon.links)
  const ge=a.byOrigin[origin]
  if(!ge)throw Error('No active GE-002 origin')
  const actual=oj.impact(origin,'reject')
  const flags=destinations(actual).length
  return {ceiling,oj:a,faxon:b,
    ge002:{origin,flags,suppressed:actual.suppressed.length,walk:actual,
      twoOther:ge.twoOther,twoTotal:ge.twoTotal,added:ge.added},
    grade:gradeImpact(ge.twoOther,[a.graph.mean,b.graph.mean],actual.suppressed.length),
    archiveGrade:gradeImpact(ge.twoTotal,[a.twoTotalMean,b.twoTotalMean],ge.twoTotal[4]-ge.twoTotal[5])}
}

// Use the same typed walk in every arm. Removing equal-rank arcs tests
// strict ascent. Assigning one common rank removes the level restriction.
export function levels(m:Manifest,records:Vertex[],links:Edge[]){
  function compare(s:Snapshot){
    const graph=engine(s,false).metrics
    return {links:s.edges.length,graph,controls:indexed(s,graph)}
  }
  const s=snapshot(m,records,links)
  const declared=compare(s)
  const crossOnly=compare(snapshot(m,records,s.edges.filter(l=>s.ranks.get(l.from)!==s.ranks.get(l.to))))
  const commonRank=records.map(r=>s.ranks.get(r.id)?{...r,type:m.levels[0].types[0]}:r)
  const unrestricted=compare(snapshot(m,commonRank,links))
  return {declared,crossOnly,unrestricted,sameLevelDelta:declared.graph.mean-crossOnly.graph.mean,
    removingLevelDelta:unrestricted.graph.mean-declared.graph.mean}
}

export function dense(seed:string){
  const {nodes,edges}=density(seed)
  const bands=['L1','L2','L3','L4']
  const m=manifest.parse({levels:bands.map(label=>({label,types:[label]})),entities:['Entity'],execution:['Work'],
    records:Object.fromEntries([...bands,'Entity','Work'].map(t=>[t,{}])),
    links:{FLOW:{channel:'validity',reliance:'to',labels:['Feeds','Uses']}}})
  const records=nodes.map(n=>({id:n.id,type:bands[n.level-1],status:'active' as const}))
  const links=edges.map(({from,to,channel,reliance}:Arc)=>{
    if(channel!=='validity'||reliance!=='to')throw Error('Unexpected density relation')
    const row={from,to,type:'FLOW',status:'active' as const}
    return {...row,id:linkId(row)}
  })
  return {ceiling,...levels(m,records,links)}
}
