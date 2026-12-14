import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {z} from 'zod'
import {Graph} from '../engine/graph.js'
import {sha,slug} from '../engine/model.js'
import {address,preset} from '../engine/workspace.js'

const page=z.strictObject({start:z.int().positive(),end:z.int().positive()})
const record=z.looseObject({
  id:slug,type:z.string(),title:z.string(),summary:z.string(),content:z.string(),status:z.string(),
  replacesIds:z.array(slug).optional(),replacedByIds:z.array(slug).optional(),
  documentId:z.string().optional(),pageRange:page.optional(),rejectedAt:z.string().optional(),rejectionReason:z.string().optional()
})
const bundle=z.strictObject({
  workspaceId:z.string(),caseId:z.string(),userId:z.string(),caseContext:z.record(z.string(),z.unknown()),
  documents:z.array(z.looseObject({id:z.string(),fileName:z.string(),pageCount:z.int().positive().optional()})),
  records:z.array(record),links:z.array(z.looseObject({fromRecordId:slug,toRecordId:slug,type:z.string(),
    status:z.string(),explanation:z.string(),strength:z.string()}))
})
type Demo=z.infer<typeof bundle>
const keys=['oj','faxon'] as const
const names:Record<string,string>={'case-oj-simpson-demo':'oj-simpson','case-faxon-commons-demo':'faxon'}
const original='71b1d47031c5074cfdd4c34c741e784cd46c5562692d77ec4f8e4cdc6f619059'

/** Only the authored archive is trusted as an ESM data module. Graph files can never select code. */
export async function loadCase(input:string,archive=fileURLToPath(new URL('../../../demo.zip',import.meta.url))){
  const key=z.enum(keys).parse(input)
  const bytes=readFileSync(archive)
  if(sha(bytes)!==original)throw Error('Unrecognized demo archive')
  const tmp=mkdtempSync(join(tmpdir(),'aske-demo-'))
  try{
    const local=join(tmp,'demo.zip'),dir=join(tmp,'demo')
    writeFileSync(local,bytes)
    execFileSync('/usr/bin/unzip',['-q',local,'-d',tmp])
    writeFileSync(join(dir,'package.json'),JSON.stringify({type:'module',imports:{
      '#/demo/*':'./*.ts','#/types/*':'./stub.ts','#/lib/*':'./stub.ts'}}))
    writeFileSync(join(dir,'stub.ts'),'export const caseDisplayName = c => c.caption;')
    const module=await import(pathToFileURL(join(dir,key+'CaseDemo.ts')).href)
    const {agentThread,agentInstructions,...data}=module[key+'CaseDemo']
    bundle.parse(data)
    return data as Demo
  }finally{rmSync(tmp,{recursive:true,force:true})}
}

function lifecycle(status:string){
  switch(status){
    case 'PROVISIONAL':case 'PROPOSED':return 'proposed'
    case 'ACCEPTED':case 'PENDING_REPLACEMENT':return 'active'
    case 'REPLACED':return 'superseded'
    case 'REJECTED':return 'retired'
    default:throw Error('Unknown disposition '+status)
  }
}
const author='lawstruct-import'
export function importCase(root:string,source:Demo){
  const {caseId,userId,workspaceId,caseContext,documents,records,links}=bundle.parse(source)
  const name=slug.parse(names[caseId])
  const g=Graph.create(address(root,name),preset('case',name),{author})
  const files=new Map<string,{file:string,pages:number}>()
  for(const doc of documents){
    const extracts=records.filter(r=>r.documentId===doc.id)
    const count=doc.pageCount??Math.max(1,...extracts.map(r=>r.pageRange?.end??1))
    const pages=Array.from({length:count},(_,i)=>{
      const content=extracts.filter(r=>(r.pageRange?.start??1)===i+1).map(r=>r.content)
      return ['Synthetic · '+doc.id+' · page '+(i+1),...content].join('\n\n')
    })
    const {fileName,...metadata}=doc
    const row=g.ingest(fileName,Buffer.from(pages.join('\f')),{author,format:'text',synthetic:true,metadata})
    files.set(doc.id,{file:row.id,pages:count})
  }
  const rows=records.map(r=>{
    const {id,type,content:text,summary,title,status,rejectedAt,rejectionReason,pageRange,replacesIds,...rest}=r
    // Some archived document replacements appear only on the predecessor.
    const inverse=records.filter(p=>p.replacedByIds?.includes(id)).map(p=>p.id)
    const replaces=[...new Set([...replacesIds??[],...inverse])]
    const pending=records.some(p=>p.status==='PROPOSED'&&p.replacesIds?.includes(id))
    const metadata:Record<string,unknown>={}
    const fields:Record<string,unknown>={}
    const specs={...g.manifest.fields,...g.manifest.records[type].fields}
    for(const [k,v] of Object.entries(rest)){
      if(Object.hasOwn(specs,k))fields[k]=v
      else metadata[k]=v
    }
    if(!replacesIds&&inverse.length)metadata.inverseOnly=true
    if(pending&&status==='ACCEPTED')metadata.originallyAccepted=true
    const sources=[]
    const basis:{id:string,version:number,lineage?:true}[]=replaces.map(key=>{
      const prior=records.find(p=>p.id===key)
      return {id:key,version:1,...(prior?.status==='REPLACED'?{lineage:true as const}:{})}
    })
    if(r.documentId){
      const f=files.get(r.documentId)
      if(!f)throw Error('Missing document')
      if(!pageRange)metadata.wholeFile=true
      sources.push({kind:'page',file:f.file,start:pageRange?.start??1,end:pageRange?.end??f.pages})
      basis.push({id:f.file,version:1})
    }
    return {kind:'record',id,type,title,summary,text,fields,metadata,status:lifecycle(status),sources,basis,
      replaces:replaces.length?replaces:undefined,rejectedAt,rejectionReason,provisional:status==='PROVISIONAL'}
  })
  const edges=links.map(({fromRecordId:from,toRecordId:to,type,status,explanation:note,strength,...metadata})=>{
    if(strength!==(status==='ACCEPTED'?'STRONG':'MODERATE'))throw Error('Non-derived strength')
    return {kind:'link',type,from,to,status:lifecycle(status),note,metadata}
  })
  g.commit([{kind:'context',data:{...caseContext,archive:{caseId,userId,workspaceId}}},...rows,...edges],{author})
  return g
}

/** Reconstruct from current kernel rows, typed fields, locators and archive-only metadata. */
export function exportCase(g:Graph):Demo{
  const {archive,...caseContext}=g.context!.data
  const documents=g.files.map(f=>({...f.metadata,fileName:f.name}))
  const records=g.records.map(r=>{
    const {inverseOnly,wholeFile,originallyAccepted,...extra}=r.metadata??{}
    const status=r.status==='active'?(g.pending(r.id).length&&!originallyAccepted?'PENDING_REPLACEMENT':'ACCEPTED'):
      r.status==='superseded'?'REPLACED':r.provisional?'PROVISIONAL':'PROPOSED'
    const loc=r.sources[0]
    return {...extra,...r.fields,id:r.id,type:r.type,title:r.title,summary:r.summary,content:r.text,status,
      ...(r.replaces&&!inverseOnly?{replacesIds:r.replaces}:{}),
      ...(r.rejectedAt?{rejectedAt:r.rejectedAt,rejectionReason:r.rejectionReason}:{}),
      ...(!wholeFile&&loc?.kind==='page'?{pageRange:{start:loc.start,end:loc.end}}:{})}
  })
  const links=g.links.map(l=>({...l.metadata,fromRecordId:l.from,toRecordId:l.to,type:l.type,
    status:l.status==='active'?'ACCEPTED':'PROPOSED',strength:l.status==='active'?'STRONG':'MODERATE',
    explanation:l.note}))
  return bundle.parse({...archive as object,caseContext,documents,records,links})
}
