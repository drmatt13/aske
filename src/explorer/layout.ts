import {Vector3} from 'three'
import type {Entry,Indexed} from './model.js'

export type Box={x:number,y:number,width:number,height:number}
export type Card=Box&{id:string,band:number,type:string,nodes:Entry[],depth:number}
export type Band=Box&{label:string,index:number,count:number}
export type Layout=ReturnType<typeof layout>
export type Viewport={yaw:number,pitch:number,x:number,y:number,zoom:number}
export const front:Viewport={yaw:0,pitch:0,x:0,y:0,zoom:1}

export function layout(graph:Indexed,w:number,h:number){
  const width=Math.max(320,w),mobile=width<760
  const lane=mobile?Math.max(62,Math.floor(width*.17)):Math.min(188,Math.floor(width*.137))
  const gap=mobile?5:10
  const inset=mobile?6:14
  const header=mobile?0:Math.min(165,Math.max(134,Math.round(width*.125)))
  const rowGap=mobile?21:32
  const left=lane+gap,mid=width-2*left
  const groups=Array.from({length:7},()=>new Map<string,Entry[]>())
  for(const n of graph.nodes){
    const g=groups[n.band]
    if(!g.has(n.type))g.set(n.type,[])
    g.get(n.type)!.push(n)
  }
  const {levels,execution,entities}=graph.manifest
  const ordering=[...levels.map(l=>l.types),[...groups[4].keys()],execution,entities]
  const labels=[...levels.map(l=>l.label),'Source files','Execution plane','Entities']
  const cols=(i:number)=>{
    if(i>4)return 1
    const usable=(i===4?width:mid)-header-2*inset
    return Math.max(1,Math.min(groups[i].size,Math.floor((usable+gap)/(mobile?99:127))))
  }
  const rows=(i:number)=>Math.ceil(groups[i].size/cols(i))
  const cardHeight=mobile?42:54
  const sideHeight=mobile?64:cardHeight
  const heights=groups.slice(0,5).map((_,i)=>
    Math.max(i===4?86:94,Math.max(1,rows(i))*(cardHeight+rowGap)+(mobile?58:25)))
  const natural=heights.reduce((a,b)=>a+b)+4*gap
  const total=Math.max(h,natural,Math.max(rows(5),rows(6))*(sideHeight+rowGap)+heights[4]+150)
  const cards:Card[]=[],bands:Band[]=[]
  let y=0
  for(let i=0;i<7;i++){
    const depth=i<4?34-i*18:i===4?-34:0
    const height=i<5?heights[i]+(total-natural)*(i===4?.14:.215):bands[3].y+bands[3].height
    const band={index:i,label:labels[i],x:i<4?left:i===6?width-lane:0,y:i<5?y:0,
      width:i<4?mid:i===4?width:lane,height,count:[...groups[i].values()].reduce((s,g)=>s+g.length,0)}
    bands.push(band)
    if(i<5)y+=height+gap
    const pad=i>4&&mobile?3:inset
    const reserved=i<5?header:0
    const types=ordering[i].filter(t=>groups[i].has(t))
    const ncols=cols(i)
    const cardWidth=Math.min(212,(band.width-reserved-2*pad-(ncols-1)*gap)/ncols)
    const offset=i>4?42:mobile?36:0
    for(const [j,type] of types.entries()){
      const row=Math.floor(j/ncols),n=Math.min(ncols,types.length-row*ncols)
      const x=band.x+reserved+(band.width-reserved-n*(cardWidth+gap)+gap)/2+(j%ncols)*(cardWidth+gap)
      const size=i>4?sideHeight:cardHeight
      const cy=band.y+offset+(band.height-offset-rows(i)*(size+rowGap)+rowGap)/2+row*(size+rowGap)
      cards.push({id:i+'-'+type,type,nodes:groups[i].get(type)!,x,y:cy,width:cardWidth,height:size,band:i,depth})
    }
  }
  return {width,height:total,bands,cards,mobile,header}
}

// Orthographic orbit around the poster. Project centers and keep text facing the reader.
export function project(layout:Layout,view:Viewport){
  const cx=layout.width/2,cy=layout.height/2
  const axisY=new Vector3(0,1,0),axisX=new Vector3(1,0,0)
  return (x:number,y:number,z=0)=>{
    const p=new Vector3(x-cx,y-cy,z).applyAxisAngle(axisY,view.yaw).applyAxisAngle(axisX,view.pitch)
    return {x:cx+view.x+view.zoom*p.x,y:cy+view.y+view.zoom*p.y,z:p.z}
  }
}
