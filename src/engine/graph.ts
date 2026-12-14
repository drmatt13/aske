import {existsSync,mkdirSync,readFileSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {z} from 'zod'
import {active,canonical,json,label,manifest,readable,rowSchema,sha,
  type Embedding,type Pin,type RecordRow} from './model.js'
import {State,pinState} from './state.js'
import {append,atomic,empty,inspect,locked,readLog,safe,type Tip} from './log.js'
import {clean,recordPath,render} from './markdown.js'
import {impact} from './impact.js'
import {chunksOf,lineLocator,prepareSource,resolveLocator,
  type Chunk,type IngestOptions,type Locator,type SourceFile} from './sources.js'
import {Catalog,type SearchOptions} from './retrieval.js'

type Write={author?:string,key?:string}
type Open={asOf?:number,repair?:boolean}
type Payload={file:SourceFile,bytes:Buffer,pages:string[]}
const text=(path:string)=>readFileSync(path,'utf8')
const txt=(id:string)=>'sources/'+id+'.txt'
const original=(f:SourceFile)=>f.format==='pdf'?'sources/'+f.id+'.pdf':txt(f.id)
const decode=(bytes:Buffer)=>new TextDecoder('utf8',{ignoreBOM:true,fatal:true}).decode(bytes)

export class Graph {
  readonly dir:string
  private readonly state=new State()
  private readonly pageCache=new Map<string,string[]>()
  private tip:Tip=empty
  private catalog?:Catalog
  private chunksCache?:Chunk[]
  private readonly historical:boolean

  private constructor(dir:string,historical=false){
    this.dir=resolve(dir)
    this.historical=historical
  }
  static create(dir:string,input:unknown,opts:Write={}){
    const value=manifest.parse(input)
    const g=new Graph(dir)
    if(safe(g.dir))throw Error('Graph directory exists')
    mkdirSync(g.dir,{recursive:true})
    g.commit([{kind:'graph',value}],opts)
    return g
  }
  static open(dir:string,options:Open={}){
    const g=new Graph(dir,options.asOf!==undefined)
    inspect(g.dir)
    g.tip=readLog(g.dir,(header,raw)=>{
      const rows=raw.map(v=>rowSchema.parse(v))
      g.state.validate(rows,(s,f)=>g.locate(s,f))
      g.state.apply(rows)
      if(header.key&&header.intent)g.state.keys.set(header.key,header.intent)
    },options.asOf)
    if(!g.tip.head||!g.manifest)throw Error('Graph integrity failure: missing manifest')
    if(!g.historical&&options.repair!==false)g.repair()
    return g
  }
  get head(){return this.tip.head}
  get manifest(){return this.state.manifest}
  get records(){return this.state.records}
  get live(){return this.records.filter(active)}
  get links(){return this.state.links}
  get files(){return this.state.files}
  get context(){return this.state.context}
  get(id:string){return this.state.get(id)}
  version(id:string,n:number){return this.state.versions.get(id)?.[n-1]}
  withWriter<T>(task:()=>T):T{
    return locked(this.dir,()=>{
      this.assertCurrent()
      return task()
    })
  }
  configureEmbedding(embedding:Embedding,store:string){
    return this.commit([{kind:'graph',value:{...this.manifest,embedding,vectorStore:{plugin:store}}}])
  }
  pending(id:string){return this.state.pending(id)}
  incident(id:string){return this.state.incident(id)}
  private assertCurrent(){
    if(this.historical)throw Error('Historical graph is read-only')
    if((safe(join(this.dir,'log.jsonl'))?.size??0)!==this.tip.size)
      throw Error('Stale writer, reopen graph')
  }
  private locate(s:Locator,f:SourceFile){
    return resolveLocator(s,f,this.pages(f))
  }
  resolve(s:Locator){
    const f=this.get(s.file)
    if(f?.kind!=='file')throw Error('Unknown file')
    return this.locate(s,f)
  }
  line(id:string,start:number,end:number){
    const f=this.get(id)
    if(f?.kind!=='file')throw Error('Unknown source')
    return lineLocator(f,this.pages(f),start,end)
  }
  private readSource(path:string){
    safe(join(this.dir,'sources'))
    safe(join(this.dir,path))
    return readFileSync(join(this.dir,path))
  }
  pages(f:SourceFile){
    if(f.format==='external')return []
    const cached=this.pageCache.get(f.id)
    if(cached)return cached
    const bytes=this.readSource(txt(f.id))
    if(sha(bytes)!==(f.format==='pdf'?f.textHash:f.id))throw Error('Source text integrity failure '+f.name)
    const pages=f.format==='pdf'||f.synthetic&&f.format==='text'?decode(bytes).split('\f'):[decode(bytes)]
    if(canonical(pages.map(p=>p.length))!==canonical(f.pages))throw Error('Page metadata mismatch')
    this.pageCache.set(f.id,pages)
    return pages
  }
  verify(id:string,external?:Buffer){
    const f=this.get(id)
    if(f?.kind!=='file')throw Error('Unknown source')
    const bytes=f.format==='external'?external:this.readSource(original(f))
    if(!bytes)throw Error('Supply external bytes to verify '+f.name)
    if(bytes.length!==f.size||sha(bytes)!==id)throw Error('Source integrity failure '+f.name)
    this.pageCache.delete(id)
    this.pages(f)
    return {id,bytes:bytes.length,verified:true}
  }

  ingest(name:string,bytes:Buffer,options:IngestOptions & Write & {replace?:string}={}){
    const {author,key,replace,...settings}=options
    const known=this.get(sha(bytes))
    if(known?.kind==='file'){
      this.verify(known.id,bytes)
      return known
    }
    const pdf=settings.format==='pdf'||(!settings.format&&!settings.language&&/\.pdf$/i.test(name))
    if(settings.format!=='external'&&!settings.uri&&
      (pdf?this.manifest.extract.pdf!=='pdfkit/1':this.manifest.extract.text!=='text/1'))
      throw Error('Unregistered extractor for '+name)
    const {file,pages}=prepareSource(name,bytes,settings,this.manifest.chunker.maxBytes)
    const prior=replace?this.get(replace):file.format==='code'?
      this.files.find(f=>f.format==='code'&&f.status==='active'&&f.name===file.name&&f.path===file.path&&f.uri===file.uri):undefined
    if(replace&&prior?.kind!=='file')throw Error('Unknown predecessor')
    const changes:unknown[]=[file]
    if(prior)changes.push({kind:'file',id:prior.id,status:'superseded',reason:'Revised as '+file.id})
    this.write(changes,{author,key},{file,bytes,pages})
    return this.get(file.id) as SourceFile
  }

  commit(changes:unknown[],options:Write={}){
    return this.write(changes,options)
  }
  private write(changes:unknown[],options:Write,payload?:Payload){
    const author=label.parse(options.author??'local').trim()
    const at=new Date().toISOString()
    const key=options.key===undefined?undefined:label.parse(options.key)
    const intent=key?sha(canonical([changes,author])):undefined
    if(key&&this.state.keys.has(key)){
      if(this.state.keys.get(key)!==intent)throw Error('Idempotency key reused with a different payload')
      return this.head
    }
    return locked(this.dir,()=>{
      this.assertCurrent()
      const rows=this.state.prepare(json(canonical(changes)) as unknown[],author,at)
      for(const row of rows)if(row.kind==='file'&&!this.get(row.id)&&row.id!==payload?.file.id)
        throw Error('New files require intake')
      this.state.validate(rows,(s,f)=>this.locate(s,f))
      for(const r of this.state.affected(rows)){
        const path=join(this.dir,recordPath(r))
        if(safe(path)&&!clean(text(path)))throw Error('Pending edit: '+recordPath(r))
      }
      if(payload&&payload.file.format!=='external'){
        const {file,bytes,pages}=payload
        atomic(this.dir,original(file),bytes,true)
        if(file.format==='pdf')atomic(this.dir,txt(file.id),pages.join('\f'),true)
        this.pageCache.set(file.id,pages)
      }
      this.tip=append(this.dir,this.tip,rows,{author,at,key,intent})
      this.state.apply(rows)
      if(key&&intent)this.state.keys.set(key,intent)
      this.catalog=undefined
      if(rows.some(r=>r.kind==='file'))this.chunksCache=undefined
      this.project(this.state.affected(rows),rows.some(r=>r.kind==='graph'),rows.some(r=>r.kind==='context'),true)
      return this.head
    })
  }

  proposeReplacement(ids:string[],successors:unknown[],options:Write={}){
    if(!ids.length||!successors.length)throw Error('Empty proposal')
    const members=successors.map(v=>z.looseObject({id:z.string(),basis:z.array(z.unknown()).optional()}).parse(v))
    const proposalSet=members.map(s=>s.id)
    const basis=ids.map(id=>{
      const r=this.get(id)
      if(r?.kind!=='record'||r.status!=='active')throw Error('Expected active predecessor')
      return {id,version:r.version}
    })
    if(proposalSet.some(id=>this.get(id)))throw Error('A proposal needs a new identity')
    return this.commit(members.map(r=>({...r,kind:'record',status:'proposed',replaces:ids,proposalSet,
      basis:[...r.basis??[],...basis]})),options)
  }
  acceptReplacement(id:string,options:Write={}){
    const p=this.get(id)
    if(p?.kind!=='record'||p.status!=='proposed'||!p.replaces?.length)throw Error('Expected replacement')
    const members=(p.proposalSet??[id]).map(key=>{
      const r=this.get(key)
      if(r?.kind!=='record'||r.status!=='proposed'||r.rejectedAt||
         r.basis.some(pin=>!pin.graph&&pinState(pin,this.get(pin.id))))throw Error('Rebase stale proposal')
      return {id:key,basis:r.basis.filter(pin=>pin.graph||!p.replaces!.includes(pin.id))}
    })
    return this.replace(p.replaces,members,options)
  }
  replace(ids:string[],successors:unknown[],options:Write={}){
    if(!ids.length||!successors.length||new Set(ids).size!==ids.length)throw Error('Invalid replacement set')
    const pins=ids.map(id=>{
      const old=this.get(id)
      if(old?.kind!=='record'||old.status!=='active')throw Error('Expected active predecessor')
      return {id,version:old.version+1,lineage:true}
    })
    const members=successors.map(raw=>z.looseObject({id:z.string(),basis:z.array(z.unknown()).optional()}).parse(raw))
    const carried=new Map<string,unknown>()
    for(const id of ids)for(const l of this.incident(id)){
      if(l.status!=='active'||ids.includes(l.from)&&ids.includes(l.to))continue
      for(const r of members){
        const from=l.from===id?r.id:l.from,to=l.to===id?r.id:l.to
        const key=[from,l.type,to].join('--')
        if(!this.get(key))carried.set(key,{kind:'link',from,to,type:l.type,status:'proposed',
          note:'Reassess after replacement of '+ids.join(', ')})
      }
    }
    return this.commit([
      ...ids.map(id=>({kind:'record',id,status:'superseded'})),
      ...members.map(r=>({...r,kind:'record',status:'active',provisional:false,replaces:ids,basis:[...r.basis??[],...pins]})),
      ...carried.values()
    ],options)
  }
  retire(id:string,reason:string,options:Write={}){
    const row=this.get(id)
    if(!row)throw Error('Unknown object')
    return this.commit([{...row,version:row.version+1,status:'retired',reason}],options)
  }
  promote(id:string,to:Graph,options:Write={}){
    this.assertCurrent()
    const r=this.get(id)
    if(r?.kind!=='record'||!active(r))throw Error('Promote an active record')
    if(to.manifest.name===this.manifest.name||to.dir===this.dir)throw Error('Choose a different graph')
    if(to.get(id)||!to.manifest.records[r.type])throw Error('Incompatible destination or ID collision')
    const payloads=new Set(r.sources.map(s=>s.file))
    for(const hash of payloads){
      const f=this.get(hash)
      if(f?.kind!=='file')throw Error('Missing source')
      const known=to.get(hash)
      if(known?.kind==='file'&&known.status==='active')continue
      if(f.format==='external'||known)throw Error('Destination needs an active copy of '+f.name)
      if(f.format==='code'&&to.files.some(other=>other.status==='active'&&other.name===f.name))
        throw Error('Conflicting code at destination')
      this.verify(hash)
      const {format,language,synthetic,reliability}=f
      to.ingest(f.name,this.readSource(original(f)),{format,language,synthetic,reliability,author:options.author})
    }
    const {title,summary,text,fields,sources,type}=r
    return to.commit([{kind:'record',id,type,title,summary,text,fields,sources,
      basis:[{graph:this.manifest.name,id,version:r.version}]}],options)
  }
  impact(origin:string,event:'accept'|'reject'='reject'){
    if(this.get(origin)?.kind!=='record')throw Error('Unknown record '+origin)
    return impact(this.manifest,this.records,this.links,origin,event)
  }
  stale(peer?:(name:string)=>Graph|undefined){
    const results:{id:string,inputs:{pin:Pin,reason:string}[]}[]=[]
    for(const r of this.records)if(readable(r)){
      const inputs=r.basis.flatMap(pin=>{
        const source=pin.graph?peer?.(pin.graph)?.get(pin.id):this.get(pin.id)
        const reason=pinState(pin,source)
        return reason?[{pin,reason}]:[]
      })
      if(inputs.length)results.push({id:r.id,inputs})
    }
    return results
  }
  get chunks(){
    return this.chunksCache??=this.files.filter(f=>f.status==='active'&&f.format!=='external')
      .flatMap(f=>chunksOf(f,this.pages(f)))
  }
  get index(){return this.catalog??=new Catalog(this.records,this.chunks)}
  search(query:string,options:SearchOptions={}){
    return this.index.search(query,{limit:this.manifest.retrieval.k,neighbors:this.manifest.retrieval.neighbors,...options})
  }
  pack(ids:string[],options:{bytes?:number,neighbors?:boolean,continuation?:string}={}){
    return this.index.context(ids,{neighbors:this.manifest.retrieval.neighbors,...options})
  }
  private rendered(r:RecordRow){
    return render(r,this.manifest,this.incident(r.id),this.state.get,s=>this.resolve(s),p=>pinState(p,this.get(p.id)))
  }
  markdown(id:string){
    const r=this.get(id)
    if(r?.kind!=='record')throw Error('Unknown record')
    return this.rendered(r)
  }

  private project(records:RecordRow[],graph:boolean,context:boolean,write:boolean){
    const work:(()=>void)[]=[],pending:string[]=[]
    const put=(relative:string,value?:string,editable=false)=>{
      const path=join(this.dir,relative)
      const current=safe(path)?text(path):undefined
      if(current===value)return
      if(editable&&current!==undefined&&!clean(current)){pending.push(relative);return}
      if(value!==undefined)work.push(()=>atomic(this.dir,relative,value))
      else work.push(()=>{
        unlinkSync(path)
        for(const folder of [dirname(path),join(this.dir,'records')])
          if(existsSync(folder)&&!readdirSync(folder).length)rmdirSync(folder)
      })
    }
    if(graph)put('graph.json',JSON.stringify(this.manifest,null,2)+'\n')
    if(graph&&context&&this.tip.offset!==this.tip.size){
      // A damaged tail can have projections with no surviving log row.
      // Remove only stamped, unedited projections, preserving pending edits.
      const root=join(this.dir,'records')
      if(safe(root))for(const path of readdirSync(root,{recursive:true,encoding:'utf8'})){
        if(!/^[A-Za-z0-9_]+\/[a-z0-9-]+\.md$/.test(path))continue
        const id=path.split('/')[1].slice(0,-3)
        if(!this.get(id))put('records/'+path,undefined,true)
      }
      if(!this.context)put('context.md')
    }
    if(context&&this.context)put('context.md','# Graph context · version '+this.context.version+'\n\n'+
      '\x60\x60\x60json\n'+JSON.stringify(json(canonical(this.context.data)),null,2)+'\n\x60\x60\x60\n')
    for(const r of records)put(recordPath(r),readable(r)?this.rendered(r):undefined,true)
    if(write)for(const apply of work)apply()
    return {changes:work.length,pending}
  }
  private repair(){
    const plan=this.project(this.records,true,true,false)
    if(!plan.changes)return
    // During a live commit a reader uses the verified prefix and does not publish projections.
    try{
      locked(this.dir,()=>{
        this.assertCurrent()
        this.project(this.records,true,true,true)
      })
    }catch(e){if(!(e instanceof Error&&/Another writer|Stale writer/.test(e.message)))throw e}
  }
  check(){
    const disk=Graph.open(this.dir)
    const {changes,pending}=disk.project(disk.records,true,true,false)
    if(changes||pending.length)throw Error('Pending or inconsistent projections '+pending.join(', '))
    const verified=disk.files.filter(f=>f.format!=='external').map(f=>disk.verify(f.id))
    return {head:disk.head,records:disk.records.length,links:disk.links.length,verified,external:disk.files.length-verified.length}
  }
}
