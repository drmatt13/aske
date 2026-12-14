import {z} from 'zod'
import {active,canonical,checkFields,level,linkId,rowSchema,slug,
  type ObjectRow,type Row,type RecordRow,type Manifest,type Context,type Pin,type Link} from './model.js'
import type {Locator,SourceFile} from './sources.js'

type Lookup=(id:string)=>ObjectRow|undefined
type Collection=Map<string,Set<string>>
function freeze(value:unknown){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freeze(child)
    Object.freeze(value)
  }
}
function associate(map:Collection,key:string,id:string){
  if(!map.has(key))map.set(key,new Set())
  map.get(key)!.add(id)
}

export function pinState(pin:Pin,source:ObjectRow|undefined){
  if(!source)return 'missing'
  if(source.version!==pin.version)return 'now version '+source.version+' · '+source.status
  if(source.status==='superseded'&&pin.lineage)return
  if(source.status!=='active')return source.status
  if(source.kind==='record'&&!active(source))return source.rejectedAt?'rejected':'provisional'
}

const draft=z.looseObject({kind:z.enum(['file','record','link','context','graph'])})
export class State {
  manifest!:Manifest
  graphVersion=0
  context?:Context
  readonly rows=new Map<string,ObjectRow>()
  readonly versions=new Map<string,ObjectRow[]>()
  readonly keys=new Map<string,string>()
  private readonly adjacency:Collection=new Map()
  private readonly dependents:Collection=new Map()
  readonly get=(id:string)=>this.rows.get(id)
  get records(){return [...this.rows.values()].filter(r=>r.kind==='record')}
  get links(){return [...this.rows.values()].filter(r=>r.kind==='link')}
  get files(){return [...this.rows.values()].filter(r=>r.kind==='file')}
  incident(id:string){
    return [...this.adjacency.get(id)??[]].sort().map(key=>this.get(key) as Link)
  }
  pending(id:string){
    return this.records.filter(r=>r.status==='proposed'&&!r.rejectedAt&&r.replaces?.includes(id)).map(r=>r.id)
  }

  prepare(raw:unknown[],author:string,at:string,whole=false){
    const taken=new Set<string>()
    return raw.map(value=>{
      const d=draft.parse(value)
      if(d.kind==='context'||d.kind==='graph'){
        const version=d.kind==='graph'?this.graphVersion:this.context?.version??0
        return rowSchema.parse({...d,version:version+1})
      }
      if(d.kind==='record'&&!d.id){
        const base=String(d.title??'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,96).replace(/^-|-$/g,'')
        const stem=slug.safeParse(base).success?base:'record'
        d.id=stem
        for(let k=2;this.rows.has(String(d.id))||taken.has(String(d.id));k++)d.id=stem+'-'+k
      }
      if(d.kind==='link')d.id=linkId(z.object({from:slug,type:z.string(),to:slug}).parse(d))
      const id=z.string().parse(d.id)
      taken.add(id)
      const prior=this.get(id)
      if(d.version!==undefined&&d.version!==(prior?.version??0)+1)throw Error('Version conflict '+id)
      const stamp=d.kind==='record'?{author,at}:{}
      return rowSchema.parse({status:'active',...(whole?{}:prior),...d,...stamp,version:(prior?.version??0)+1})
    })
  }

  validate(rows:Row[],resolve:(s:Locator,file:SourceFile)=>void){
    if(!rows.length)throw Error('Empty transaction')
    const next=new Map<string,ObjectRow>()
    let graph=false,context=false
    for(const r of rows){
      if(r.kind==='graph'){
        if(graph||r.version!==this.graphVersion+1||rows.length!==1)throw Error('Invalid graph revision')
        if(this.graphVersion){
          const structural=({embedding,vectorStore,...rest}:Manifest)=>canonical(rest)
          if(structural(r.value)!==structural(this.manifest))throw Error('Incompatible manifest revision')
        }
        graph=true
      }else if(r.kind==='context'){
        if(context||r.version!==(this.context?.version??0)+1)throw Error('Invalid context revision')
        context=true
      }else{
        if(next.has(r.id))throw Error('Repeated id '+r.id)
        next.set(r.id,r)
      }
    }
    if(!this.graphVersion&&!graph)throw Error('Missing manifest')
    const get:Lookup=id=>next.get(id)??this.get(id)
    const m=this.manifest
    const checkAttribution=(link:Link,a:RecordRow)=>{
      const rule=m.records[a.type]
      if(!rule?.attribution||link.status==='retired'||link.status==='superseded')return
      for(const [key,value] of Object.entries(a.fields)){
        const spec=rule.fields?.[key]??m.fields?.[key]
        const field=typeof spec==='object'&&'list'in spec?spec.list:spec
        if(typeof field==='object'&&'ref'in field&&m.entities.includes(field.ref)&&
          (Array.isArray(value)?value.includes(link.to):value===link.to))
          throw Error('Attribution uses a field reference only')
      }
    }
    const frame=rows.find(r=>r.kind==='context')??this.context
    if(context)for(const r of this.records)if(!next.has(r.id)&&active(r))checkFields(m,r,get,frame)
    for(const r of next.values()){
      const old=this.get(r.id)
      if(r.version!==(old?.version??0)+1||old&&(old.kind!==r.kind||
        'type'in old&&(!('type'in r)||r.type!==old.type)))throw Error('Identity or version changed '+r.id)
      if(r.status==='retired'&&!r.reason)throw Error('A retirement needs a reason')
      if(old?.status==='superseded'&&r.status!=='superseded')throw Error('Superseded objects are historical')
      if(r.kind==='link'){
        const rule=m.links[r.type],a=get(r.from),b=get(r.to)
        if(!rule||r.id!==linkId(r)||a?.kind!=='record'||b?.kind!=='record'||a.id===b.id)
          throw Error('Invalid link '+r.id)
        if(m.requireNote&&!r.note)throw Error('Link requires explanation')
        checkAttribution(r,a)
        for(const [end,record] of [['from',a],['to',b]] as const){
          const allowed=rule[end]
          const entity=m.entities.includes(record.type)
          if(allowed&&!allowed.includes(record.type)||entity&&(!allowed||rule.channel!=='none'))
            throw Error('Disallowed endpoint '+record.type+' on '+r.id)
        }
      }else if(r.kind==='record'){
        checkFields(m,r,get,frame)
        if(m.records[r.type].attribution)for(const link of this.incident(r.id)){
          if(link.from===r.id&&!next.has(link.id))checkAttribution(link,r)
        }
        if(old?.kind==='record'&&old.status==='active'&&r.status==='proposed')throw Error('Propose a successor instead')
        if(old?.kind==='record'&&old.proposalSet&&r.status!=='proposed'&&old.status==='proposed'){
          for(const id of old.proposalSet)if(next.get(id)?.status!==r.status)
            throw Error('Decide the whole proposal set atomically')
        }
        if(r.proposalSet){
          if(!r.proposalSet.includes(r.id)||!r.replaces?.length)throw Error('Invalid proposal set')
          for(const id of r.proposalSet){
            const member=get(id)
            if(member?.kind!=='record'||canonical(member.proposalSet)!==canonical(r.proposalSet)||
              canonical(member.replaces)!==canonical(r.replaces))throw Error('Inconsistent proposal set')
          }
        }
        if(Boolean(r.rejectedAt)!==Boolean(r.rejectionReason))throw Error('Rejection requires time and reason')
        if(r.provisional&&r.status!=='proposed')throw Error('Provisional records must be proposed')
        if(level(m,r.type)===m.levels.length&&!r.sources.length)throw Error('A source record requires a locator')
        for(const s of r.sources){
          const f=get(s.file)
          if(f?.kind!=='file')throw Error('Unknown source')
          resolve(s,f)
        }
        for(const p of r.basis){
          if(p.graph){
            if(p.graph===m.name)throw Error('Use a local basis for local records')
            continue
          }
          const input=get(p.id)
          if(!input||input.version<p.version||p.id===r.id&&p.version===r.version)
            throw Error('Unknown input revision '+p.id)
          if(p.lineage&&(!r.replaces?.includes(p.id)||input.status!=='superseded'))
            throw Error('Lineage must name a superseded predecessor')
        }
        for(const id of r.replaces??[]){
          const prior=get(id)
          if(id===r.id||prior?.kind!=='record'||(r.status==='active'&&prior.status!=='superseded'))
            throw Error('Invalid replacement '+id)
          if(r.status==='active'&&!(old?.kind==='record'&&old.replaces?.includes(id))&&!next.has(id))
            throw Error('Accept all predecessors in one transaction')
        }
        if(r.status==='retired'){
          for(const ref of this.records){
            const live=get(ref.id)
            if(live?.kind==='record'&&live.status!=='retired'&&live.status!=='superseded')checkFields(m,live,get,frame)
          }
        }
      }else if(old?.kind==='file'){
        const expected={...old,status:r.status,reason:r.reason,version:r.version}
        if(canonical(r)!==canonical(expected))throw Error('Immutable source metadata')
      }
    }
  }

  apply(rows:Row[]){
    for(const row of rows){
      freeze(row)
      if(row.kind==='graph'){this.manifest=row.value;this.graphVersion=row.version;continue}
      if(row.kind==='context'){this.context=row;continue}
      const prior=this.get(row.id)
      if(prior?.kind==='record')for(const p of prior.basis)this.dependents.get(p.id)?.delete(row.id)
      this.rows.set(row.id,row)
      if(!this.versions.has(row.id))this.versions.set(row.id,[])
      this.versions.get(row.id)!.push(row)
      if(row.kind==='link'){
        associate(this.adjacency,row.from,row.id)
        associate(this.adjacency,row.to,row.id)
      }else if(row.kind==='record'){
        for(const p of row.basis)if(!p.graph)associate(this.dependents,p.id,row.id)
      }
    }
  }

  affected(rows:Row[]){
    const ids=new Set<string>()
    for(const r of rows)if('id'in r){
      ids.add(r.id)
      if(r.kind==='link'){ids.add(r.from);ids.add(r.to)}
      for(const l of this.incident(r.id)){ids.add(l.from);ids.add(l.to)}
      for(const id of this.dependents.get(r.id)??[])ids.add(id)
    }
    return [...ids].map(this.get).filter((r):r is RecordRow=>r?.kind==='record')
  }
}
