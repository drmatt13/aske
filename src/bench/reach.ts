// Supplemental exposed diagnostic only. The frozen ablation keeps its depth-3 cap.
import type {Graph} from '../engine/graph.js'
import {origin} from './protocol.js'

export function reach(start:string,pairs:[string,string][]){
  const seen=new Set([start]),totals:number[]=[]
  for(;;){
    const prior=new Set(seen)
    for(const [a,b] of pairs)if(prior.has(a)||prior.has(b)){seen.add(a);seen.add(b)}
    if(prior.size===seen.size)return totals
    totals.push(seen.size-1)
  }
}
export function rawDepth(g:Graph){
  const live=new Set(g.live.map(r=>r.id))
  const edges=g.links.filter(l=>l.status==='active'&&live.has(l.from)&&live.has(l.to))
  return [true,false].map(navigation=>reach(origin,edges
    .filter(l=>navigation||g.manifest.links[l.type].channel!=='none').map(l=>[l.from,l.to])))
}
