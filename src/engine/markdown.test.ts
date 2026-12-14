import {test} from 'node:test'
import assert from 'node:assert/strict'
import {render,clean} from './markdown.js'
import {sample} from './fixture.js'
import {manifest,type RecordRow} from './model.js'
test('frontmatter holds full outgoing links and literal strings, edits break rendering stamp',()=>{
  const row:RecordRow={id:'test',kind:'record',title:'no',type:'Goal',status:'active',version:1,
    author:'writer',at:new Date().toISOString(),text:'3.10',fields:{},basis:[],sources:[]}
  const md=render(row,manifest.parse(sample),[],()=>undefined,()=>'',()=>undefined)
  assert.ok(clean(md))
  assert.match(md,/title: "no"/)
  assert.match(md,/text: "3.10"/)
  assert.match(md,/links: \[\]/)
  assert.ok(!clean(md.replace('3.10','3.11')))
})

test('generated relationships distinguish retired and proposed links from active evidence',()=>{
  const row:RecordRow={id:'result',kind:'record',title:'Result',type:'Idea',status:'active',version:1,
    author:'writer',at:new Date().toISOString(),fields:{},basis:[],sources:[]}
  const md=render(row,manifest.parse(sample),['retired','proposed','active'].map((s,i)=>({
    kind:'link',id:'rel-'+i,from:'result',to:'input-'+i,type:'USES',version:1,status:s as RecordRow['status']
  })),()=>undefined,()=>'',()=>undefined)
  assert.match(md,/- Uses .*input-0.*retired/)
  assert.match(md,/- Uses .*input-1.*proposed/)
  assert.match(md,/- Uses input-2\n/)
})
