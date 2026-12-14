import {z} from 'zod'
import type {Graph} from '../engine/graph.js'
import {slug,label} from '../engine/model.js'

const frame=z.object({workspace:label,planes:z.array(z.object({graph:slug,label})).min(1)})
type Promotion={from:string,to:string,id:string,target:string,version:number,stale:boolean}
export function planeView(g:Graph,peer:(name:string)=>Graph|undefined){
  const result=frame.safeParse(g.context?.data)
  if(!result.success)return
  const {workspace,planes}=result.data
  const promotions:Promotion[]=[]
  const available=planes.flatMap(p=>{
    const view=p.graph===g.manifest.name?g:peer(p.graph)
    if(!view||view.context?.data.workspace!==workspace)return []
    return [{...p,view}]
  })
  for(const {graph,view} of available){
    const stale=view.stale(peer)
    for(const row of view.records)for(const pin of row.basis)if(pin.graph&&available.some(p=>p.graph===pin.graph)){
      promotions.push({from:pin.graph,id:pin.id,to:graph,target:row.id,version:pin.version,
        stale:stale.some(s=>s.id===row.id&&s.inputs.some(i=>i.pin===pin))})
    }
  }
  return {workspace,planes:available.map(({view,...p})=>p),promotions}
}
