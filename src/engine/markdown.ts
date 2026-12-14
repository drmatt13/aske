import {canonical,readable,sha,type RecordRow,type Manifest,type ObjectRow,type Link,type Pin} from './model.js'
import type {Locator} from './sources.js'

export const recordPath=(r:RecordRow)=>'records/'+r.type+'/'+r.id+'.md'
const stamp=/\n<!-- aske:([a-f0-9]{64}) -->\n$/
export function clean(md:string){
  const match=stamp.exec(md)
  return !!match&&sha(md.slice(0,match.index))===match[1]
}
const escape=(s:string)=>s.replace(/[\[\]\\]/g,'\\$&').replace(/[\r\n]+/g,' ')
function reference(r:ObjectRow|undefined,id:string){
  if(!r)return id
  if(r.kind==='record'){
    const title=escape(r.title)
    return readable(r)?'['+title+'](../'+r.type+'/'+r.id+'.md)':title+' ('+r.status+')'
  }
  return r.kind==='file'?r.name:r.id
}
function location(s:Locator){
  switch(s.kind){
    case 'page':return 'pages '+s.start+'–'+s.end
    case 'line':return 'lines '+s.start+'–'+s.end+' · bytes '+s.byteStart+'–'+s.byteEnd
    case 'span':return 'page '+s.page+' · bytes '+s.start+'–'+s.end
    case 'time':return s.startMs+'–'+s.endMs+' ms'
    case 'region':return 'region '+s.box.join(', ')+(s.page?' · page '+s.page:'')
  }
}

export function render(r:RecordRow,m:Manifest,incident:Link[],get:(id:string)=>ObjectRow|undefined,
  resolve:(s:Locator)=>string,stale:(p:Pin)=>string|undefined){
  const links=incident.filter(l=>l.from===r.id)
  const header={...r,links}
  const lines=['---',...Object.entries(header).sort(([a],[b])=>a<b?-1:a>b?1:0)
    .filter(([,v])=>v!==undefined).map(([k,v])=>k+': '+canonical(v)),'---','# '+r.title,'']
  if(r.summary)lines.push(r.summary,'')
  lines.push('<!-- body -->',r.text??'','<!-- generated -->')
  if(r.rejectedAt)lines.push('','Rejected · '+r.rejectionReason)
  if(r.sources.length){
    lines.push('','## Evidence')
    for(const s of r.sources){
      const quote=Array.from(resolve(s).trim().replace(/\s+/gu,' ')).slice(0,200).join('')
      lines.push('- '+reference(get(s.file),s.file)+' · '+location(s)+(quote?' · “'+quote+'”':''))
    }
  }
  if(r.basis.length){
    lines.push('','## Relies on')
    for(const p of r.basis){
      const text=p.graph?p.graph+'/'+p.id:reference(get(p.id),p.id)
      const status=p.graph?'check in workspace':stale(p)??(p.lineage?'lineage':'current')
      lines.push('- '+text+' · version '+p.version+' · '+status)
    }
  }
  if(incident.length){
    lines.push('','## Links')
    for(const l of incident){
      const own=l.from===r.id,other=own?l.to:l.from
      const label=m.links[l.type].labels[own?0:1]
      lines.push('- '+label+' '+reference(get(other),other)+(l.status==='active'?'':' · '+l.status)+(l.note?' — '+l.note:''))
    }
  }
  const body=lines.join('\n')+'\n'
  return body+'\n<!-- aske:'+sha(body)+' -->\n'
}
