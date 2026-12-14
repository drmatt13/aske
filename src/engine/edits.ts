import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import type {Graph} from './graph.js'
import {inspect,safe} from './log.js'
import {clean} from './markdown.js'
import {canonical,json,linkId,readable,sha,slug,symbol,type RecordRow} from './model.js'

const header=z.looseObject({id:slug.optional(),type:symbol.optional(),kind:z.literal('record').optional(),
  version:z.int().positive().optional(),author:z.string().optional(),at:z.string().optional(),
  links:z.array(z.looseObject({type:symbol,to:slug,from:slug.optional(),kind:z.literal('link').optional(),
    id:z.string().optional(),version:z.int().positive().optional()})).optional()})

function parse(raw:string,old?:RecordRow){
  const lines=raw.replaceAll('\r\n','\n').split('\n')
  const end=lines.indexOf('---',1)
  if(lines[0]!=='---'||end<1)throw Error('Expected fenced frontmatter')
  const entries=new Map<string,unknown>()
  for(const line of lines.slice(1,end)){
    const m=/^([a-zA-Z][a-zA-Z0-9]*): (.+)$/.exec(line)
    if(!m||entries.has(m[1]))throw Error('Expected one unique key and JSON value per line')
    entries.set(m[1],json(m[2]))
  }
  const draft=header.parse(Object.fromEntries(entries))
  const body=lines.indexOf('<!-- body -->',end+1)
  const generated=lines.lastIndexOf('<!-- generated -->')
  if(body<0&&old)throw Error('Missing body marker')
  if(body>=0&&generated<=body)throw Error('Missing generated marker')
  const content=body>=0?lines.slice(body+1,generated).join('\n'):lines.slice(end+1).join('\n').replace(/\n$/,'')
  if(content!==(old?.text??'')&&(body>=0||content)){
    if(draft.text!==old?.text&&draft.text!==content&&draft.text!==undefined)
      throw Error('Conflicting text and body edits')
    draft.text=content
  }
  return draft
}

// A checksum alone could describe a valid rendering copied from a different graph.
export function localProjection(g:Graph,id:string,raw:string){
  if(!clean(raw))return false
  try{
    const {links,...row}=parse(raw)
    return row.id===id&&!!row.version&&canonical(row)===canonical(g.version(id,row.version))&&
      !!links&&links.every(l=>l.from===id&&l.id&&l.version&&canonical(l)===canonical(g.version(l.id,l.version)))
  }catch{return false}
}

/** Parse all changes before taking any action. Only paths derived from validated names reach the log. */
export function planEdits(g:Graph){
  inspect(g.dir)
  const edits:Record<string,string>={},changes:unknown[]=[]
  const root=join(g.dir,'records')
  if(!safe(root))return {changes,edits}
  for(const file of readdirSync(root,{recursive:true,encoding:'utf8'}).sort()){
    if(!file.endsWith('.md'))continue
    const parts=file.slice(0,-3).split('/')
    if(parts.length!==2)throw Error('Expected records/TYPE/id.md')
    const type=symbol.parse(parts[0]),id=slug.parse(parts[1])
    const prior=g.get(id)
    if(prior&&(prior.kind!=='record'||prior.type!==type||!readable(prior)))throw Error('Cannot edit identity '+id)
    const raw=readFileSync(join(root,file))
    const text=new TextDecoder('utf8',{fatal:true}).decode(raw)
    if(prior&&text===g.markdown(id))continue
    edits['records/'+file]=sha(raw)
    const {links,version,author,at,...row}=parse(text,prior)
    if(row.id!==undefined&&row.id!==id||row.type!==undefined&&row.type!==type)
      throw Error('File and record identities differ '+file)
    if(prior?version!==prior.version:version!==undefined&&version!==1)throw Error('Stale file version '+id)
    if(author!==prior?.author||at!==prior?.at)throw Error('Commit metadata is read-only')
    if(prior&&row.status!==prior.status)throw Error('Use lifecycle operations for status changes')
    const record={...row,id,type,kind:'record'}
    if(!prior||canonical({...record,version,author,at})!==canonical(prior))
      changes.push({...record,version:(prior?.version??0)+1})
    const outgoing=g.incident(id).filter(l=>l.from===id)
    if(prior&&!links&&outgoing.length)throw Error('Explicit outgoing links array required')
    const seen=new Set<string>()
    for(const item of links??[]){
      const next={...item,kind:'link',from:id},key=linkId(next)
      if(item.from!==undefined&&item.from!==id||item.id!==undefined&&item.id!==key||seen.has(key))
        throw Error('Invalid or duplicate outgoing link '+key)
      seen.add(key)
      const current=g.get(key)
      if(current&&current.kind!=='link')throw Error('Invalid link identity')
      if(current?item.version!==current.version:item.version!==undefined&&item.version!==1)
        throw Error('Stale link version '+key)
      if(!current||canonical(next)!==canonical(current))
        changes.push({...next,version:(current?.version??0)+1})
    }
    for(const l of outgoing)if(!seen.has(l.id)&&l.status!=='retired')
      changes.push({...l,version:l.version+1,status:'retired',reason:'Removed from outgoing links in '+file})
  }
  return {changes,edits}
}
