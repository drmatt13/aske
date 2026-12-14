import {z} from 'zod'
import {fileSchema,locatorSchema} from './sources.js'

export {canonical,json,sha} from './codec.js'

const portable=(s:string)=>!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(s)
export const slug=z.string().max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).refine(portable)
export const symbol=z.string().max(80).regex(/^[A-Za-z][A-Za-z0-9_]*$/)
  .refine(s=>portable(s)&&!Object.hasOwn(Object.prototype,s))
export const label=z.string().refine(s=>s.trim().length>0)
const integer=z.int().positive()
const names=z.array(symbol).min(1)
const scalar=z.union([z.enum(['string','number','boolean','date','json']),
  z.strictObject({enum:z.array(label).min(1)}),z.strictObject({ref:symbol})])
const fields=z.record(symbol,z.union([scalar,z.strictObject({list:scalar})]))
const recordSpec=z.strictObject({
  fields:fields.optional(),required:z.array(symbol).optional(),
  attribution:z.boolean().optional(),
  rules:z.array(z.strictObject({
    when:z.record(z.string(),z.union([z.string(),z.boolean()])).optional(),
    require:z.array(z.string()).optional(),forbid:z.array(z.string()).optional(),
    ordered:z.tuple([symbol,symbol]).optional()
  })).optional()
})
const linkSpec=z.strictObject({
  labels:z.tuple([label,label]),channel:z.enum(['support','validity','contest','none']),
  reliance:z.enum(['from','to','both','none']),from:names.optional(),to:names.optional()
}).refine(l=>(l.channel==='none')===(l.reliance==='none'),'Channel and reliance must both be none or both carry change')
export const embedding=z.strictObject({
  plugin:symbol,model:label,digest:label,dimensions:integer.max(65536),metric:z.literal('cos'),input:z.literal('plain')
})
export const manifest=z.strictObject({
  name:slug.default('sample'),format:z.literal('aske/2').default('aske/2'),preset:slug.optional(),
  levels:z.array(z.strictObject({label,types:names})).length(4),
  entities:names,execution:names,records:z.record(symbol,recordSpec),links:z.record(symbol,linkSpec),
  fields:fields.optional(),requireNote:z.boolean().default(false),
  extract:z.strictObject({text:label,pdf:label}).default({text:'text/1',pdf:'pdfkit/1'}),
  chunker:z.strictObject({name:z.literal('structural'),maxBytes:integer.min(4).max(1048576)})
    .default({name:'structural',maxBytes:512}),
  retrieval:z.strictObject({ranker:z.literal('bm25'),k:integer,neighbors:z.boolean()})
    .default({ranker:'bm25',k:3,neighbors:true}),
  impact:z.strictObject({accept:z.int().min(0).max(32),reject:z.int().min(0).max(32),sibling:z.boolean().default(false)})
    .default({accept:2,reject:3,sibling:false}),
  embedding:embedding.optional(),vectorStore:z.strictObject({plugin:symbol}).default({plugin:'exact'})
}).superRefine((m,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:'custom',message})
  const types=[...m.levels.flatMap(l=>l.types),...m.entities,...m.execution]
  if(new Set(types.map(t=>t.toLowerCase())).size!==types.length||
    types.length!==Object.keys(m.records).length||types.some(t=>!m.records[t]))
    fail('Each declared type must occupy exactly one band, with unique portable names')
  const labels=m.levels.map(l=>l.label)
  if(new Set([...labels,'Entities','Execution plane','Source files']).size!==7)fail('Duplicate band label')
  for(const spec of Object.values(m.links))for(const t of [...spec.from??[],...spec.to??[]])
    if(!m.records[t])fail('Undeclared endpoint '+t)
  for(const rule of Object.values(m.records)){
    const defs={...m.fields,...rule.fields}
    for(const f of rule.required??[])if(!defs[f])fail('Undeclared required field '+f)
    for(const s of Object.values(defs)){
      const v=typeof s==='object'&&'list'in s?s.list:s
      if(typeof v==='object'&&'ref'in v&&!m.records[v.ref])fail('Undeclared reference type')
    }
  }
})
export type Manifest=z.infer<typeof manifest>
export type Embedding=z.infer<typeof embedding>
export function level(m:Manifest,type:string){
  if(m.entities.includes(type))return 0
  if(m.execution.includes(type))return 2
  const n=m.levels.findIndex(l=>l.types.includes(type))
  if(n<0)throw Error('Undeclared type '+type)
  return n+1
}

const status=z.enum(['active','proposed','superseded','retired'])
const metadata=z.record(z.string(),z.unknown())
const base={id:slug,version:integer,status,reason:label.optional(),metadata:metadata.optional()}
const pin=z.strictObject({graph:slug.optional(),id:label,version:integer,lineage:z.literal(true).optional()})
const recordSchema=z.strictObject({
  ...base,kind:z.literal('record'),type:symbol,title:label.max(1024),summary:z.string().optional(),
  text:z.string().optional(),fields:z.record(symbol,z.unknown()).default({}),
  sources:z.array(locatorSchema).default([]),basis:z.array(pin).default([]),
  author:label,at:z.iso.datetime({offset:true}),replaces:z.array(slug).optional(),
  proposalSet:z.array(slug).min(1).optional(),
  rejectedAt:z.iso.datetime({offset:true}).nullish(),rejectionReason:label.nullish(),
  provisional:z.boolean().optional()
})
const linkSchema=z.strictObject({
  ...base,kind:z.literal('link'),id:label,type:symbol,from:slug,to:slug,note:label.optional(),downReason:label.optional()
})
const graphSchema=z.strictObject({kind:z.literal('graph'),version:integer,value:manifest})
const contextSchema=z.strictObject({kind:z.literal('context'),version:integer,data:metadata})
export const rowSchema=z.discriminatedUnion('kind',[graphSchema,contextSchema,recordSchema,linkSchema,fileSchema])
export type Row=z.infer<typeof rowSchema>
export type RecordRow=z.infer<typeof recordSchema>
export type Link=z.infer<typeof linkSchema>
export type ObjectRow=Extract<Row,{id:string}>
export type Context=z.infer<typeof contextSchema>
export type Pin=z.infer<typeof pin>
export const linkId=(l:{from:string,type:string,to:string})=>[l.from,l.type,l.to].join('--')
export const readable=(r:RecordRow)=>r.status==='active'||r.status==='proposed'
export const active=(r:RecordRow)=>r.status==='active'&&!r.rejectedAt&&!r.provisional

export function checkFields(m:Manifest,r:RecordRow,get:(id:string)=>ObjectRow|undefined,context?:Context){
  const rule=m.records[r.type]
  if(!rule)throw Error('Undeclared type '+r.type)
  const defs={...m.fields,...rule.fields}
  const read=(path:string):unknown=>{
    const keys=path.split('.')
    let value:unknown=r.fields
    if(keys[0]==='$context'){keys.shift();value=context?.data}
    if(path==='$basis')return r.basis.length||undefined
    for(const key of keys){
      if(!value||typeof value!=='object'||!Object.hasOwn(value,key))return undefined
      value=(value as Record<string,unknown>)[key]
    }
    return value
  }
  const present=(path:string)=>{
    const value=read(path)
    return typeof value==='string'?!!value.trim():value!=null
  }
  for(const check of rule.rules??[]){
    if(!Object.entries(check.when??{}).every(([path,v])=>typeof v==='boolean'?present(path)===v:read(path)===v))continue
    for(const key of check.require??[])if(!present(key))throw Error('Required '+key)
    for(const key of check.forbid??[])if(present(key))throw Error('Incompatible '+key)
    if(check.ordered){
      const [start,end]=check.ordered
      if(present(end)&&(!present(start)||String(read(end))<String(read(start))))throw Error('Invalid order '+start+' / '+end)
    }
  }
  for(const f of rule.required??[])if(!Object.hasOwn(r.fields,f))throw Error('Required field '+f)
  for(const [key,value] of Object.entries(r.fields)){
    const spec=defs[key]
    if(!spec)throw Error('Undeclared field '+key)
    const many=typeof spec==='object'&&'list'in spec
    const field=many?spec.list:spec
    const values=many?z.array(z.unknown()).parse(value):[value]
    for(const v of values){
      if(typeof field==='object'&&'ref'in field){
        const target=get(slug.parse(v))
        if(target?.kind!=='record'||target.type!==field.ref||target.status==='retired')throw Error('Invalid reference '+key)
      }else if(typeof field==='object')z.enum(field.enum).parse(v)
      else if(field==='date')z.iso.date().parse(v)
      else if(field!=='json'&&typeof v!==field)throw Error('Incorrect value for '+key)
    }
  }
}
