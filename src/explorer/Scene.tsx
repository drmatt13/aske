import {useLayoutEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import {Focus,Minus,Orbit,Plus,RotateCcw,FileText} from 'lucide-react'
import {front,layout,project,type Card,type Viewport} from './layout.js'
import {displayType,loadEdges,type Edge,type Indexed} from './model.js'
import {styleColors,dash,threads} from './paint.js'
import type {ImpactView} from '../server/types.js'

type Props={graph:Indexed,selected?:string,preview?:ImpactView,allLinks:boolean,
  onGroup:(ids:string[],label:string)=>void,onSelect:(id:string)=>void}
const clamp=(value:number,max:number)=>Math.max(-max,Math.min(max,value))
const at=(x:number,y:number)=>'translate('+x+' '+y+')'

function stackTitle(c:Card){
  return c.band===4?c.type:displayType(c.type)
}

export default function GraphScene({graph,onGroup,onSelect,selected,preview,allLinks}:Props){
  const host=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState({w:1200,h:680})
  const [camera,setCamera]=useState(front)
  const [hover,setHover]=useState<string>()
  const [orbit,setOrbit]=useState(false)
  const drag=useRef<{x:number,y:number,view:Viewport,pan:boolean}|null>(null)
  useLayoutEffect(()=>{
    const el=host.current!
    const read=()=>setSize({w:el.clientWidth,h:el.clientHeight})
    read()
    const resize=new ResizeObserver(read)
    resize.observe(el)
    return ()=>resize.disconnect()
  },[])
  const scene=useMemo(()=>layout(graph,size.w,size.h),[graph,size])
  const {mobile,width,height,bands}=scene
  const projectPoint=project(scene,camera)
  const zoom=(factor:number)=>setCamera(c=>({...c,zoom:Math.min(2.8,Math.max(.7,c.zoom*factor))}))
  const reset=()=>{setCamera(front);setOrbit(false)}
  const shift=(dx:number,dy:number,pan:boolean,view=camera)=>setCamera(pan?
    {...view,x:clamp(view.x+dx,width),y:clamp(view.y+dy,height)}:
    {...view,yaw:clamp(view.yaw+dx*.004,.52),pitch:clamp(view.pitch-dy*.004,.35)})
  function down(e:PointerEvent){
    if((e.target as Element).closest('button')||e.pointerType==='touch'&&!orbit)return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={x:e.clientX,y:e.clientY,view:camera,pan:e.shiftKey||e.button!==0||camera.zoom>1&&!orbit}
  }
  const cards=scene.cards.map(c=>{
    const p=projectPoint(c.x+c.width/2,c.y+c.height/2,c.depth)
    const scale=Math.min(1.4,Math.max(.8,camera.zoom*Math.cos(camera.yaw)))
    return {...c,x:p.x-c.width*scale/2,y:p.y-c.height*scale/2,width:c.width*scale,height:c.height*scale}
  })
  const active=hover??cards.find(c=>c.nodes.some(n=>n.id===selected))?.id
  const affected=new Set(preview?.hits.map(h=>h.id))
  const causes=new Set(preview?.hits.flatMap(h=>h.causes.flatMap(c=>c.links)))
  const focus=(e:Edge)=>e.from===selected||e.to===selected||causes.has(e.id)
  const visible=graph.edges.filter(e=>selected?focus(e):allLinks||e.style!=='none'||!e.link)
  for(const e of loadEdges(selected,preview)){visible.push(e);causes.add(e.id)}
  const obstacles=bands.map(b=>({x:b.x,y:b.y,width:mobile||b.index>4?b.width:scene.header,
    height:b.index>4?90:mobile?30:b.height}))
  const paths=threads(cards,visible,obstacles,{x:0,y:0,width,height},mobile)
  const connections=new Set(paths.flatMap(t=>t.a.id===active?[t.b.id]:t.b.id===active?[t.a.id]:[]))
  const narrow=width<480
  return <><div className="viewport" ref={host}>
    <div className="poster" role="region" aria-label="Knowledge graph" tabIndex={0}
      style={{width,height,touchAction:orbit?'none':'pan-y'}}
      onPointerDown={down} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}
      onPointerMove={e=>{const d=drag.current;if(d)shift(e.clientX-d.x,e.clientY-d.y,d.pan,d.view)}}
      onKeyDown={e=>{
        if(e.target!==e.currentTarget)return
        const motion:Record<string,[number,number]>={ArrowLeft:[-28,0],ArrowRight:[28,0],ArrowUp:[0,-28],ArrowDown:[0,28]}
        const move=motion[e.key]
        if(move)shift(move[0],move[1],e.shiftKey)
        else if(['+','='].includes(e.key))zoom(1.15)
        else if(e.key==='-')zoom(1/1.15)
        else if(['0','Home'].includes(e.key))reset()
        else return
        e.preventDefault()
      }}>
      {bands.map(b=><section key={b.index} data-band={b.label} aria-label={b.label} className={'band band-'+b.index}
        style={{left:b.x,top:b.y,width:b.width,height:b.height}}>
        <div className="band-head" style={!mobile&&b.index<5?{width:scene.header}:undefined}>
          <small>{b.index<4?'Level '+(b.index+1):b.index===4?'Intake':b.index===5?'Work':'Level 0'}</small>
          <h2>{b.label}</h2>
          <span>{b.count} {b.index===4?'files':b.count===1?'record':'records'}</span>
        </div>
      </section>)}
      <svg className="threads" width={width} height={height} aria-label="Relationships">
        <defs>{Object.entries(styleColors).map(([name,color])=><marker key={name} id={'arrow-'+name}
          markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0 0 L8 4 L0 8Z" fill={color}/></marker>)}</defs>
        {['stroke','text'].map(layer=>paths.map(t=>{
          const {style,reliance}=t.first
          const emphasis=preview?t.edges.some(e=>causes.has(e.id)):hover?hover===t.a.id||hover===t.b.id:
            selected?t.edges.some(focus):true
          const color=styleColors[style]
          return <g key={layer+t.key} data-channel={layer==='stroke'?style:undefined} data-count={t.edges.length} opacity={emphasis?1:.105}>
            {layer==='stroke'?<>
            <title>{t.edges.map(e=>e.from+' → '+e.type+' → '+e.to).join('\n')}</title>
            <path d={t.path} stroke={color} strokeWidth={preview&&emphasis?2.7:style==='none'?1.2:1.65}
              strokeDasharray={dash[style]} fill="none" markerEnd={'url(#arrow-'+style+')'}/>
            {(['from','to'] as const).map((side,i)=>reliance===side||reliance==='both'?
              <circle key={side} data-affected={side} cx={i?t.q.x:t.p.x} cy={i?t.q.y:t.p.y} r={3.7}
                fill={color} stroke="white" strokeWidth="1.4"/>:null)}
            {(t.at.x!==t.anchor.x||t.at.y!==t.anchor.y)&&<path
              d={'M'+t.anchor.x+' '+t.anchor.y+' L'+t.at.x+' '+t.at.y} stroke={color} strokeWidth=".8" opacity=".6"/>}
            </>:<g transform={at(t.at.x,t.at.y)} className="edge-caption">
              <rect x={-t.width/2} y={-t.height/2} width={t.width} height={t.height} rx={3}/>
              <text textAnchor="middle" y={3} fill={style==='none'?'#4a5865':color}>{t.text}</text>
            </g>}
          </g>
        }))}
      </svg>
      {cards.map(c=>{
        const ids=c.nodes.map(n=>n.id),stale=c.nodes.some(n=>n.stale)
        const lit=ids.some(id=>affected.has(id))
        const label=stackTitle(c)
        const selectedStack=selected&&ids.includes(selected)
        return <button type="button" key={c.id} data-type={c.type}
          aria-label={label+', '+ids.length+(c.band===4?' file':' record')+(ids.length===1?'':'s')+(stale?', stale':'')}
          title={label+' · '+ids.length} className={['stack','stack-'+c.band,selectedStack?'selected':'',lit?'lit':'',
            stale?'stale':'',active&&active!==c.id&&!connections.has(c.id)&&!lit?'quiet':''].join(' ')}
          style={{left:c.x,top:c.y,width:c.width,height:c.height}}
          onPointerEnter={e=>{if(e.pointerType!=='touch')setHover(c.id)}} onPointerLeave={()=>setHover(undefined)}
          onClick={()=>ids.length===1?onSelect(ids[0]):onGroup(ids,label)}>
          <span className="stack-name">{c.band===4&&<FileText size={14}/>}<strong>{label}</strong><b>{ids.length}</b></span>
          <span className="beads" aria-hidden="true">{c.nodes.slice(0,Math.max(1,Math.floor((c.width-20)/7))).map(n=>
            <i key={n.id} className={n.stale?'stale-ring':affected.has(n.id)?'flagged':n.record?.status==='proposed'?'pending':''}/>)}</span>
        </button>
      })}
    </div>
    </div><div className="camera" role="group" aria-label="View controls">
      <button title="Zoom out" aria-label="Zoom out" onClick={()=>zoom(1/1.15)}><Minus size={16}/></button>
      <button aria-label="Reset zoom" onClick={()=>setCamera({...camera,zoom:1})}>{Math.round(camera.zoom*100)}%</button>
      <button title="Zoom in" aria-label="Zoom in" onClick={()=>zoom(1.15)}><Plus size={16}/></button>
      <button aria-pressed={orbit} title="Orbit" aria-label="Orbit" onClick={()=>{
        setOrbit(!orbit)
        setCamera(orbit?front:{...camera,yaw:.26,pitch:-.12})
      }}><Orbit size={17}/></button>
      <button title="Reset view" aria-label="Reset view" onClick={reset}>{narrow?<RotateCcw size={16}/>:<Focus size={17}/>}</button>
    </div>
  </>
}
