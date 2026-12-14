import {z} from 'zod'
import {pdfPages} from '../plugins/extract/pdfkit.js'
import {canonical,sha} from './codec.js'

const hash=z.string().regex(/^[a-f0-9]{64}$/)
const positive=z.int().positive()
const offset=z.int().nonnegative()
const label=z.string().refine(s=>!!s.trim()&&!/[\0\r\n]/.test(s))
const name=label.refine(s=>!/[\\/:]/.test(s)&&s!=='.'&&s!=='..','Expected a filename without a path')
const maxSize=z.int().min(4).max(1_048_576)
const format=z.enum(['text','markdown','code','pdf','external'])
const attributes={
  language:label.optional(),synthetic:z.boolean().optional(),reliability:label.optional(),
  metadata:z.record(z.string(),z.unknown()).optional(),
  uri:z.string().regex(/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/).optional(),
  commit:z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/).optional(),
  path:label.refine(p=>!/[\\:]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..')).optional()
}
const options=z.strictObject({...attributes,format:format.optional()})
export type IngestOptions=z.input<typeof options>

const chunker=z.string().regex(/^structural\/1\/[1-9]\d*$/).refine(s=>maxSize.safeParse(Number(s.split('/')[2])).success)
export const fileSchema=z.strictObject({
  kind:z.literal('file'),id:hash,version:positive,status:z.enum(['proposed','active','superseded','retired']),
  reason:label.optional(),name,format,size:offset,...attributes,pages:z.array(offset).min(1).optional(),
  extractor:z.enum(['text/1','pdfkit/1']).optional(),chunker:chunker.optional(),textHash:hash.optional()
}).superRefine((f,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:'custom',message})
  if(f.status==='retired'&&!f.reason)fail('Retirement requires a reason')
  if(f.format==='external'){
    if(!f.uri||f.pages||f.extractor||f.chunker||f.textHash)fail('External sources need a URI and no extracted pages')
    if(!!f.commit!==!!f.path)fail('Repository references need both a commit SHA and relative path')
    return
  }
  if(f.uri||f.commit||f.path)fail('Repository references require external format')
  if((f.format==='code')!==!!f.language)fail('Only code requires a language tag')
  const pdf=f.format==='pdf'
  if(!f.pages||!f.chunker||f.extractor!==(pdf?'pdfkit/1':'text/1')||pdf!==!!f.textHash)
    fail('Missing or incompatible page, extractor or chunker metadata')
})

export type SourceFile=z.infer<typeof fileSchema>
export type Chunk={
  kind:'chunk',id:string,file:string,ordinal:number,page:number,start:number,end:number,text:string
}

// Page and line numbers are one-based and inclusive. All byte intervals
// are zero-based, half-open UTF-8 ranges. A span remains valid after rechunking.
const unit=z.number().min(0).max(1)
export const locatorSchema=z.discriminatedUnion('kind',[
  z.strictObject({file:hash,kind:z.literal('page'),start:positive,end:positive})
    .refine(v=>v.start<=v.end,'Inverted page range'),
  z.strictObject({file:hash,kind:z.literal('line'),start:positive,end:positive,byteStart:offset,byteEnd:positive})
    .refine(v=>v.start<=v.end&&v.byteStart<v.byteEnd,'Invalid source line range'),
  z.strictObject({file:hash,kind:z.literal('span'),page:positive,start:offset,end:positive})
    .refine(v=>v.start<v.end,'Invalid page byte range'),
  z.strictObject({file:hash,kind:z.literal('time'),startMs:offset,endMs:positive,speaker:label.optional()})
    .refine(v=>v.startMs<v.endMs,'Invalid time interval'),
  z.strictObject({file:hash,kind:z.literal('region'),page:positive.optional(),box:z.tuple([unit,unit,unit,unit])})
    .refine(({box:[x,y,w,h]})=>w>0&&h>0&&x+w<=1&&y+h<=1,'Expected a nonempty normalized box inside the page')
])
export type Locator=z.infer<typeof locatorSchema>

const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
export function prepareSource(filename:string,bytes:Buffer,input:IngestOptions={},maxBytes=512) {
  const opts=options.parse(input)
  const type=opts.format??(opts.uri?'external':opts.language?'code':/\.pdf$/i.test(filename)?'pdf':
    /\.(?:md|markdown)$/i.test(filename)?'markdown':'text')
  const base={...opts,kind:'file',name:name.parse(filename),id:sha(bytes),format:type,size:bytes.length,
    status:'active',version:1}
  if(type==='external')return {file:fileSchema.parse(base),pages:[] as string[]}
  const chunker='structural/1/'+maxSize.parse(maxBytes)
  const pdf=type==='pdf'
  const pages=pdf?pdfPages(bytes):opts.synthetic&&type==='text'?decoder.decode(bytes).split('\f'):[decoder.decode(bytes)]
  if(pdf&&pages.some(p=>p.includes('\f')))throw Error('PDF page contains a reserved page separator')
  const file=fileSchema.parse({...base,pages:pages.map(s=>s.length),chunker,
    ...(pdf?{extractor:'pdfkit/1',textHash:sha(pages.join('\f'))}:{extractor:'text/1'})})
  return {file,pages}
}

function checkPages(file:SourceFile,pages:string[]){
  if(file.format==='external'&&!pages.length)return
  if(file.pages?.length!==pages.length||pages.some((page,i)=>page.length!==file.pages![i])||
    sha(pages.join('\f'))!==(file.textHash??file.id))throw Error('Source text does not match its intake')
}

// Include the final terminator of every cited line, preserving CRLF as a
// single boundary. A trailing newline introduces no phantom extra line.
function* lines(data:Buffer){
  for(let start=0;start<data.length;){
    let end=start
    while(end<data.length&&data[end]!==10&&data[end]!==13)end++
    if(end<data.length){
      if(data[end]===13&&data[end+1]===10)end++
      end++
    }
    yield {start,end}
    start=end
  }
}

export function lineLocator(file:SourceFile,pages:string[],start:number,end:number):Extract<Locator,{kind:'line'}> {
  checkPages(file,pages)
  if(file.format==='pdf'||pages.length!==1)throw Error('Line citations require a single text, Markdown or code source')
  positive.parse(start)
  positive.parse(end)
  let n=0,byteStart=-1
  for(const line of lines(Buffer.from(pages[0]))){
    n++
    if(n===start)byteStart=line.start
    if(n===end&&byteStart!==-1)return {kind:'line',file:file.id,start,end,byteStart,byteEnd:line.end}
  }
  throw Error('Line range outside source')
}

export function resolveLocator(locator:Locator,file:SourceFile,pages:string[]):string {
  const loc=locatorSchema.parse(locator)
  if(loc.file!==file.id)throw Error('Locator names a different source')
  if(loc.kind==='line'){
    const expected=lineLocator(file,pages,loc.start,loc.end)
    if(loc.byteStart!==expected.byteStart||loc.byteEnd!==expected.byteEnd)throw Error('Line and byte ranges disagree')
    return Buffer.from(pages[0]).subarray(loc.byteStart,loc.byteEnd).toString()
  }
  checkPages(file,pages)
  if(loc.kind==='time')return ''
  if(loc.kind==='region'&&file.format==='external')return ''
  const last=loc.kind==='page'?loc.end:loc.page
  if(last!==undefined&&last>pages.length)throw Error('Page outside source')
  if(loc.kind==='region')return ''
  if(loc.kind==='page')return pages.slice(loc.start-1,loc.end).join('\f')
  const data=Buffer.from(pages[loc.page-1])
  if(loc.end>data.length)throw Error('Byte range outside page')
  return decoder.decode(data.subarray(loc.start,loc.end))
}

function* blocks(data:Buffer,code:boolean) {
  let blank=false,prior=0
  for(const {start,end} of lines(data)){
    let pos=start,indent=0
    while(pos<end&&(data[pos]===32||data[pos]===9))indent+=data[pos++]===9?4:1
    if(pos===end||data[pos]===10||data[pos]===13){blank=true;continue}
    if(blank||(code&&indent<prior))yield start
    blank=false
    prior=indent
  }
  yield data.length
}

function split(data:Buffer,start:number,limit:number,max:number,code:boolean){
  if(limit-start<=max)return limit
  let end=start+max
  while((data[end]&0xc0)===0x80)end--
  let word=end
  for(let i=end;i>start;i--){
    const b=data[i-1]
    if(b===10||b===13)return i
    if(b===32||b===9){
      if(!code)return i
      if(word===end)word=i
    }
  }
  return word
}

export function chunksOf(file:SourceFile,pages:string[]):Chunk[]{
  checkPages(file,pages)
  if(file.format==='external')return []
  const max=Number(chunker.parse(file.chunker).split('/')[2])
  const chunks:Chunk[]=[],code=file.format==='code'
  pages.forEach((pageText,i)=>{
    const data=Buffer.from(pageText),page=i+1
    let start=0
    for(const limit of blocks(data,code)){
      while(start<limit){
        const end=split(data,start,limit,max,code)
        const text=data.toString('utf8',start,end)
        if(text.trim()){
          const ordinal=chunks.length
          const id=sha(canonical([file.id,file.extractor,file.chunker,ordinal,page,start,end]))
          chunks.push({kind:'chunk',id,file:file.id,ordinal,page,start,end,text})
        }
        start=end
      }
    }
  })
  return chunks
}
