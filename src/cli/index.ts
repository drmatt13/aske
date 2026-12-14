#!/usr/bin/env node
import {readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {parseArgs} from 'node:util'
import {z} from 'zod'
import {Graph} from '../engine/graph.js'
import {json,label,linkId,slug} from '../engine/model.js'
import {locatorSchema} from '../engine/sources.js'
import {address,named,preset,workspace} from '../engine/workspace.js'
import {loadCase,importCase} from '../examples/cases.js'
import {depthmax} from '../examples/depthmax.js'
import {domains,domain} from '../examples/domains.js'
import {fingerprint,rebuild,reembed,vectorSearch} from '../engine/vectors.js'
import {ollama} from '../plugins/embed/ollama.js'
import type {SearchOptions} from '../engine/retrieval.js'

async function provider(name?:string){
  if(name!=='ollama:qwen3-embedding:0.6b')throw Error('Unsupported embedding. Use --embedding ollama:qwen3-embedding:0.6b')
  return ollama()
}

const help=[
  'ASKĒ   aske [--graphs DIR] [--author NAME] COMMAND',
  '',
  '  graph create NAME (--preset PRESET | --manifest FILE) [--embedding ollama:qwen3-embedding:0.6b]',
  '  reembed NAME [--embedding ollama:qwen3-embedding:0.6b]',
  '  evidence NAME QUERY [--file HASH] [--bytes N]   lexical plus semantic passages',
  '  example oj|faxon [--archive PATH]',
  '  example depthmax|'+domains.join('|'),
  '  promote FROM-GRAPH RECORD-ID TO-GRAPH',
  '  explore [--port 4590]',
  '  graph list | graph show NAME | graph check NAME',
  '  ingest NAME FILE [--format text|markdown|code|pdf|external] [--language LANG]',
  '                   [--reliability LABEL] [--synthetic] [--replace HASH]',
  '                   [--uri URI] [--commit SHA --path RELATIVE-PATH]',
  '  verify NAME HASH [--file EXTERNAL-FILE]',
  '  locate NAME HASH (--lines FIRST:LAST | --pages FIRST:LAST)',
  '  resolve NAME LOCATOR-JSON',
  '  record add|set NAME JSON',
  '  commit NAME   validate and append edited or new Markdown records together',
  '  link add NAME FROM TYPE TO [--note TEXT] [--down-reason TEXT]',
  '  retire NAME ID --reason TEXT',
  '  search NAME QUERY [--chunks|--records] [--limit N] [--file HASH]',
  '                    [--type TYPE] [--fields JSON] [--no-neighbors] [--vector]',
  '  impact NAME ID [--event accept|reject]',
  '  stale NAME',
  '  context set NAME JSON',
  '  context [pack] NAME ID... [--bytes N] [--continuation TOKEN] [--no-neighbors]',
  '',
  'The graph directory defaults to knowledge-graphs/. Pass JSON inline, as @FILE or via stdin with -.',
  'Line and page ranges are one-based and inclusive. Commands return JSON.'
].join('\n')

const string={type:'string'} as const
const flag={type:'boolean'} as const
const options={
  help:{...flag,short:'h'},graphs:string,author:string,manifest:string,preset:string,archive:string,
  format:string,language:string,reliability:string,synthetic:flag,replace:string,uri:string,commit:string,path:string,
  file:string,lines:string,pages:string,note:string,'down-reason':string,reason:string,
  chunks:flag,records:flag,limit:string,type:string,fields:string,event:string,embedding:string,vector:flag,
  bytes:string,continuation:string,'no-neighbors':flag,port:string
}
const read=(file:string)=>readFileSync(file==='-'?0:file,'utf8')
const input=(s:string)=>json(s==='-'?read(s):s.startsWith('@')?read(s.slice(1)):s)
const record=z.looseObject({id:slug.optional(),kind:z.literal('record').optional()})
const integer=(s:string)=>z.int().positive().parse(Number(s))

/** Keep dispatch independent of stdout so hosts can await and reuse it. */
export async function command(argv:string[]=process.argv.slice(2)):Promise<unknown>{
  const {positionals:args,values:v}=parseArgs({args:argv,allowPositionals:true,options})
  if(v.help||!argv.length)return help
  const first=args.shift()??''
  const sub=['graph','record','link'].includes(first)||(first==='context'&&['set','pack'].includes(args[0]))
  const action=sub?first+' '+(args.shift()??''):first
  const [name,arg]=args
  const root=label.parse(v.graphs??'knowledge-graphs')
  const store=workspace(root),write={author:v.author}
  const neighbors=v['no-neighbors']?{neighbors:false}:{}

  function check(n:number,allowed='',more=false){
    if(args.length<n||(!more&&args.length>n))throw Error('Wrong arguments for '+action+'. See aske --help.')
    const valid=new Set(['graphs','author',...allowed.split(' ')])
    for(const key of Object.keys(v))if(!valid.has(key))throw Error('Unexpected --'+key+' for '+action)
  }
  function open(n:number,allowed='',more=false){
    check(n,allowed,more)
    return store.open(name)
  }

  switch(action){
    case 'explore':{
      check(0,'port')
      const {serve}=await import('../server/index.js')
      const port=v.port?integer(v.port):4590
      await serve(root,port)
      console.log('ASKĒ  http://127.0.0.1:'+port)
      return
    }
    case 'example':{
      check(1,'archive')
      if(name==='depthmax')return depthmax(root).map(g=>g.manifest.name)
      const g=domains.includes(name)?domain(root,name):importCase(root,await loadCase(name,v.archive))
      return {name:g.manifest.name,records:g.records.length,links:g.links.length,files:g.files.length}
    }
    case 'promote':{
      const g=open(3)
      const to=store.open(args[2])
      g.promote(arg,to,write)
      return to.get(arg)
    }
    case 'graph create':{
      check(1,'preset manifest embedding')
      if(!!v.manifest===!!v.preset)throw Error('Choose exactly one of --preset or --manifest')
      const value=v.manifest?named(json(read(v.manifest)),name):preset(v.preset!,name)
      if(v.embedding)value.embedding=(await provider(v.embedding)).pin
      const g=Graph.create(address(root,name),value,write)
      return {name,head:g.head,dir:g.dir}
    }
    case 'graph list':
      check(0)
      return store.list()
    case 'graph show':{
      const g=open(1)
      return {name,head:g.head,manifest:g.manifest,context:g.context,records:g.records.length,
        links:g.links.length,files:g.files}
    }
    case 'graph check':
      return open(1).check()
    case 'ingest':{
      const g=open(2,'format language reliability synthetic replace uri commit path')
      const format=z.enum(['text','markdown','code','pdf','external']).optional().parse(v.format)
      return g.ingest(basename(arg),readFileSync(arg),{...write,format,language:v.language,
        reliability:v.reliability,synthetic:v.synthetic,replace:v.replace,uri:v.uri,commit:v.commit,path:v.path})
    }
    case 'verify':
      return open(2,'file').verify(arg,v.file?readFileSync(v.file):undefined)
    case 'locate':{
      const g=open(2,'lines pages')
      if(!!v.lines===!!v.pages)throw Error('Choose exactly one of --lines or --pages')
      const range=z.string().regex(/^[1-9]\d*:[1-9]\d*$/).parse(v.lines??v.pages)
      const [start,end]=range.split(':').map(integer)
      if(v.lines)return g.line(arg,start,end)
      const page={kind:'page' as const,file:arg,start,end}
      g.resolve(page)
      return page
    }
    case 'resolve':
      return open(2).resolve(locatorSchema.parse(input(arg)))
    case 'record add':
    case 'record set':{
      const g=open(2),row=record.parse(input(arg))
      if(action==='record add'&&row.id&&g.get(row.id))throw Error('ID already exists '+row.id)
      if(action==='record set'&&(!row.id||g.get(row.id)?.kind!=='record'))throw Error('Expected an existing record ID')
      g.commit([{...row,kind:'record'}],write)
      return row.id?g.get(row.id):g.records.at(-1)
    }
    case 'link add':{
      const g=open(4,'note down-reason')
      const row={kind:'link',from:arg,type:args[2],to:args[3],
        ...(v.note!==undefined?{note:v.note}:{}),
        ...(v['down-reason']!==undefined?{downReason:v['down-reason']}:{})}
      g.commit([row],write)
      return g.get(linkId(row))
    }
    case 'retire':{
      const g=open(2,'reason')
      if(!v.reason)throw Error('Retirement requires --reason')
      g.retire(arg,v.reason,write)
      return g.get(arg)
    }
    case 'commit':return {head:open(1).commitEdits(write)}
    case 'reembed':{
      const g=open(1,'embedding')
      const pin=g.manifest.embedding
      return reembed(g,await provider(v.embedding??(pin&&pin.plugin+':'+pin.model)))
    }
    case 'evidence':{
      const g=open(2,'file bytes')
      const index=await rebuild(g)
      const pin=g.manifest.embedding!
      const plugin=await provider(pin.plugin+':'+pin.model)
      if(plugin.fingerprint()!==fingerprint(pin))throw Error('Model digest changed. Run reembed.')
      const [vector]=await plugin.embed([arg],'query',new AbortController().signal)
      return index.evidence(arg,vector,{file:v.file,bytes:v.bytes===undefined?undefined:integer(v.bytes)})
    }
    case 'search':{
      const g=open(2,'chunks records limit file type fields no-neighbors vector')
      if(v.chunks&&v.records)throw Error('Search one namespace at a time')
      const fields=v.fields?z.record(z.string(),z.union([z.string(),z.boolean(),z.number()])).parse(input(v.fields)):undefined
      const filters:SearchOptions={kind:v.chunks?'chunk':'record',file:v.file,type:v.type,fields,...neighbors,
        ...(v.limit!==undefined?{limit:integer(v.limit)}:{})}
      if(!v.vector)return g.search(arg,filters)
      const pin=g.manifest.embedding
      const plugin=pin?await provider(pin.plugin+':'+pin.model).catch(()=>undefined):undefined
      return vectorSearch(g,arg,plugin,filters)
    }
    case 'impact':
      return open(2,'event').impact(arg,z.enum(['accept','reject']).optional().parse(v.event))
    case 'stale':
      return open(1).stale(store.peer)
    case 'context set':{
      const g=open(2)
      g.commit([{kind:'context',data:input(arg)}],write)
      return g.context
    }
    case 'context':
    case 'context pack':
      return open(2,'bytes continuation no-neighbors',true).pack(args.slice(1),{...neighbors,
        bytes:v.bytes===undefined?undefined:integer(v.bytes),continuation:v.continuation})
    default:throw Error('Unknown command '+action+'. See aske --help.')
  }
}

if(import.meta.main){
  try{
    const result=await command()
    if(result!==undefined)console.log(result===help?help:JSON.stringify(result))
  }catch(error){
    console.error('aske ' + (error instanceof Error?error.message:String(error)))
    process.exitCode=1
  }
}
