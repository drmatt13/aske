import {active,level,type Link,type Manifest,type RecordRow} from './model.js'

export type Channel=Manifest['links'][string]['channel']|'load'
type Vertex=Pick<RecordRow,'type'|'id'|'status'|'provisional'|'rejectedAt'>
type Edge=Pick<Link,'from'|'to'|'type'|'id'|'status'|'downReason'>
type Step={to:string,link:string,channel:Channel}
type Cause={records:string[],links:string[]}
type Severity='low'|'medium'|'high'
export type Hit={id:string,channel:Channel,depth:number,severity:Severity,causes:Cause[]}
const scale:Severity[]=['low','medium','high']

/** An impact is a request to review. No walk changes the records it visits. */
export function impact(m:Manifest,records:Vertex[],links:Edge[],origin:string,event:'accept'|'reject'='reject'){
  if(event!=='accept'&&event!=='reject')throw Error('Invalid event')
  const ranks=new Map<string,number>(),attributions=new Set<string>()
  for(const r of records){
    const rank=level(m,r.type)
    if(rank&&active(r as RecordRow))ranks.set(r.id,rank)
    if(m.records[r.type].attribution)attributions.add(r.id)
  }
  const outgoing=new Map<string,Step[]>(),incoming=new Map<string,Step[]>()
  const supports=new Map<string,Set<string>>()
  function add(from:string,to:string,edge:Edge,channel:Channel){
    const a=ranks.get(from),b=ranks.get(to)
    if(!a||!b||to===from||channel==='none'||(b>a&&!edge.downReason))return
    // Equal ranks require the same affirmative reliance as upward steps.
    if(!outgoing.has(from))outgoing.set(from,[])
    if(!incoming.has(to))incoming.set(to,[])
    outgoing.get(from)!.push({to,link:edge.id,channel})
    incoming.get(to)!.push({to:from,link:edge.id,channel})
    if(channel==='support'){
      if(!supports.has(to))supports.set(to,new Set())
      supports.get(to)!.add(from)
    }
  }
  for(const edge of links){
    if(edge.status!=='active')continue
    const {reliance,channel}=m.links[edge.type]
    if(reliance==='from'||reliance==='both')add(edge.to,edge.from,edge,channel)
    if(reliance==='to'||reliance==='both')add(edge.from,edge.to,edge,channel)
  }
  const hits=new Map<string,Hit>(),silent=new Map<string,Hit>()
  const queue:Cause[]=[{records:[origin],links:[]}]
  let visits=0
  function visit(){
    if(++visits>100000)throw Error('Impact exceeded 100000 visits')
  }
  function emit(id:string,channel:Channel,cause:Cause,depth:number){
    const support=channel==='support'?supports.get(id)!.size:0
    const table=support>=3?silent:hits
    const key=id+'/'+channel
    const attribution=(channel==='support'||channel==='contest')&&cause.records.slice(-2).some(v=>attributions.has(v))
    const base=channel==='support'?(support===1?2:depth===1?1:0):channel==='validity'&&depth===1?2:1
    const severity=attribution?'low':scale[Math.min(2,base+Number(event==='reject'))]
    if(!table.has(key))table.set(key,{id,channel,depth,severity,causes:[]})
    const hit=table.get(key)!
    if(scale.indexOf(severity)>scale.indexOf(hit.severity))hit.severity=severity
    hit.causes.push(cause)
  }
  for(const path of queue){
    if(path.links.length>=m.impact[event])continue
    for(const step of outgoing.get(path.records.at(-1)!)??[]){
      visit()
      if(path.records.includes(step.to))continue
      const next={records:[...path.records,step.to],links:[...path.links,step.link]}
      queue.push(next)
      emit(step.to,step.channel,next,next.links.length)
    }
  }
  if(m.impact.sibling){
    const reached=new Set(queue.map(p=>p.records.at(-1)!))
    for(const [out,back] of [[outgoing,incoming],[incoming,outgoing]]){
      for(const pivot of out.get(origin)??[])for(const s of back.get(pivot.to)??[]){
        visit()
        if(!reached.has(s.to))emit(s.to,'load',{records:[origin,pivot.to,s.to],links:[pivot.link,s.link]},1)
      }
    }
  }
  return {hits:[...hits.values()],suppressed:[...silent.values()],visits}
}
