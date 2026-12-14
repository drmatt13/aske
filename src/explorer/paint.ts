import type {Box,Card} from './layout.js'
import type {Edge,Style} from './model.js'

export const styleColors:Record<Style,string>={
  validity:'#295ae4',support:'#00845e',contest:'#cf3746',load:'#b4199d',none:'#74838b'
}
export const dash:Partial<Record<Style,string>>={contest:'7 4',load:'1 4',none:'3 4'}
type Point={x:number,y:number}
type Bundle={a:Card,b:Card,edges:Edge[]}
const center=(b:Box)=>({x:b.x+b.width/2,y:b.y+b.height/2})
const collides=(a:Box,b:Box)=>a.x<b.x+b.width+3&&b.x<a.x+a.width+3&&a.y<b.y+b.height+3&&b.y<a.y+a.height+3
const mix=(a:Point,b:Point,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})

export function threads(cards:Card[],edges:Edge[],obstacles:Box[],bounds:Box,compact:boolean){
  const groups=new Map<string,Bundle>(),dest=new Map<string,Card>()
  for(const card of cards)for(const node of card.nodes)dest.set(node.id,card)
  for(const e of edges){
    const a=dest.get(e.from),b=dest.get(e.to)
    if(!a||!b)continue
    const id=[a.id,e.type,b.id,e.style,e.reliance].join('|')
    if(!groups.has(id))groups.set(id,{a,b,edges:[]})
    groups.get(id)!.edges.push(e)
  }
  const avoid:Box[]=[...cards,...obstacles]
  const ends=new Map<string,string[]>()
  const side=(a:Card,b:Card)=>a===b?'top':Math.abs(a.y-b.y)<a.height||a.band>4||b.band>4?
    a.x<b.x?'right':'left':a.y<b.y?'bottom':'top'
  const mark=(a:Card,b:Card,key:string)=>{
    const s=a.id+side(a,b)
    if(!ends.has(s))ends.set(s,[])
    ends.get(s)!.push(key)
  }
  const all=[...groups.entries()].sort(([,a],[,b])=>
    Math.abs(a.a.y-a.b.y)-Math.abs(b.a.y-b.b.y)||a.a.x-b.a.x)
  for(const [id,{a,b}] of all){mark(a,b,id+'a');mark(b,a,id+'b')}
  function port(a:Card,b:Card,key:string){
    const s=side(a,b),list=ends.get(a.id+s)!
    const u=.12+.76*(list.indexOf(key)+1)/(list.length+1)
    return {x:a.x+(s==='left'?-3:s==='right'?a.width+3:a.width*u),
      y:a.y+(s==='top'?-3:s==='bottom'?a.height+3:a.height*u)}
  }
  return all.map(([key,{a,b,edges}])=>{
    const first=edges[0],p=port(a,b,key+'a'),q=port(b,a,key+'b')
    const same=Math.abs(p.y-q.y)<a.height
    const lift=same?Math.min(72,Math.max(34,Math.abs(q.x-p.x)/5)):0
    const mid=mix(p,q,.5)
    const horizontal=a.band>4||b.band>4
    const c=same?{x:p.x-(a===b?36:0),y:mid.y-lift}:horizontal?{x:mid.x,y:p.y}:{x:p.x,y:mid.y}
    const d=same?{x:q.x+(a===b?36:0),y:mid.y-lift}:horizontal?{x:mid.x,y:q.y}:{x:q.x,y:mid.y}
    const curve=(t:number)=>mix(mix(mix(p,c,t),mix(c,d,t),t),mix(mix(c,d,t),mix(d,q,t),t),t)
    const path='M'+p.x+','+p.y+' C'+c.x+','+c.y+' '+d.x+','+d.y+' '+q.x+','+q.y
    const text=first.type+(edges.length>1?' ×'+edges.length:'')
    const width=text.length*(compact?4.9:6.1)+8,height=compact?13:16
    let at=curve(.5),anchor=at
    let placed=false
    outer:for(const radius of [0,16,32,48,64,88,115]){
      for(const t of [.5,.38,.62,.25,.75,.15,.85]){
        const point=curve(t)
        for(const [dx,dy] of [[0,0],[0,-1],[0,1],[1,0],[-1,0],[-1,1],[1,-1]]){
          const rect={x:point.x+radius*dx-width/2,y:point.y+radius*dy-height/2,width,height}
          if(rect.x<3||rect.x+width>bounds.width-3||rect.y<2||rect.y+height>bounds.height-2||avoid.some(b=>collides(b,rect)))continue
          anchor=point
          at=center(rect)
          avoid.push(rect)
          placed=true
          break outer
        }
      }
    }
    if(!placed){
      // Dense mobile views can exhaust every slot along a curve. Pick the
      // nearest clear space on the poster and draw the existing leader.
      let best=Infinity
      for(let y=3;y+height<bounds.height;y+=6)for(let x=3;x+width<bounds.width;x+=6){
        const rect={x,y,width,height}
        const point=center(rect)
        const distance=(anchor.x-point.x)**2+(anchor.y-point.y)**2
        if(distance>=best||avoid.some(b=>collides(b,rect)))continue
        best=distance
        at=point
      }
      avoid.push({x:at.x-width/2,y:at.y-height/2,width,height})
    }
    return {key,a,b,edges,first,path,p,q,at,anchor,width,height,text}
  })
}
