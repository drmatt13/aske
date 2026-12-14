import {Fragment} from 'react'
import type {GraphView} from '../server/types.js'

export function Planes({view,go}:{view:GraphView,go:(graph:string,record?:string)=>void}){
  const area=view.area
  if(!area)return null
  return <div role="navigation" aria-label="Knowledge planes" className="planes">
    <strong>{area.workspace}</strong>
    {area.planes.map((p,i)=><Fragment key={p.graph}>
      {area.promotions.filter(e=>e.to===p.graph).map(e=><button type="button" key={e.from+e.target}
        className={'promotion'+(e.stale?' outdated':'')} title={e.from+' → '+p.graph+' · '+e.id+' v'+e.version}
        aria-label={'Promotion from '+e.from+' to '+p.graph+', '+e.id+' version '+e.version+(e.stale?', stale':'')}
        onClick={()=>go(e.to,e.target)}>
        <span>{area.planes[i-1]?.graph===e.from?'':e.from+' → '}{e.id} v{e.version}</span>
        <svg viewBox="0 0 88 10" preserveAspectRatio="none" aria-hidden="true">
          <circle cx="4" cy="5" r="3" fill="currentColor"/><path d="M6 5 H82" strokeDasharray="3 2" stroke="currentColor"/>
          <path d="M80 1L87 5L80 9Z" fill="currentColor"/>
        </svg>
      </button>)}
      <button className="plane" aria-current={p.graph===view.name?'page':undefined} onClick={()=>go(p.graph)}>{p.label}</button>
    </Fragment>)}
  </div>
}
