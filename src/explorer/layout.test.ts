import assert from 'node:assert/strict'
import {test} from 'node:test'
import {sample} from '../engine/fixture.js'
import {manifest,type RecordRow} from '../engine/model.js'
import {indexGraph,search} from './model.js'
import {layout} from './layout.js'
import {styleColors} from './paint.js'

test('band labels and positions come from the manifest at every viewport',()=>{
  const m=manifest.parse(sample)
  const records=Object.keys(m.records).map((type,i)=>({kind:'record',id:'item-'+i,title:'Entry '+i,type,
    fields:{},basis:[],sources:[],version:1,status:'active',at:'',author:'a'} as RecordRow))
  const graph=indexGraph({manifest:m,name:m.name,head:1,files:[],records,stale:['item-2'],links:[
    {id:'edge',kind:'link',version:1,status:'active',from:'item-1',to:'item-2',type:'USES'}]})
  assert.equal(search(graph.nodes,'Entry 0')[0].id,'item-0')
  assert.equal(graph.edges[0].reliance,'from')
  assert.equal(graph.edges[0].style,'validity')
  assert.equal(graph.nodes.filter(n=>n.stale).length,1)
  assert.equal(new Set(Object.values(styleColors)).size,5)
  for(const width of [1440,390]){
    const view=layout(graph,width,780)
    assert.deepEqual(view.bands.map(b=>b.label),['Direction','Analysis','Grounding','Sources','Source files','Execution plane','Entities'])
    assert.ok(view.bands[5].x<view.bands[0].x&&view.bands[6].x>view.bands[1].x)
    assert.ok(view.bands[4].y>view.bands[3].y)
    if(view.mobile)assert.ok(view.cards.filter(c=>c.band>4).every(c=>c.height>=60))
    assert.equal(view.cards.flatMap(c=>c.nodes).length,records.length)
    for(const c of view.cards)assert.ok(c.x>=0&&c.x+c.width<=view.width)
  }
})

test('dense bundles move labels to open space when the nearest gaps fill up',async()=>{
  const {threads}=await import('./paint.js')
  const m=manifest.parse(sample)
  const records=['Goal','Idea'].map((type,i)=>({kind:'record',id:'item-'+i,title:'Entry '+i,type,
    fields:{},basis:[],sources:[],version:1,status:'active',at:'',author:'a'} as RecordRow))
  const graph=indexGraph({manifest:m,name:m.name,head:1,files:[],records,stale:[],links:[
    {id:'edge',kind:'link',version:1,status:'active',from:'item-1',to:'item-0',type:'USES'}]})
  const scene=layout(graph,365,780)
  const routes=threads(scene.cards,Array.from({length:30},(_,i)=>({...graph.edges[0],type:'CONNECTION_'+i})),
    [],{x:0,y:0,width:365,height:780},true)
  const placed=[...scene.cards].map(c=>({x:c.x,y:c.y,width:c.width,height:c.height}))
  for(const {at,width,height} of routes){
    const x=at.x-width/2,y=at.y-height/2
    assert.ok(!placed.some(b=>x<b.x+b.width&&b.x<x+width&&y<b.y+b.height&&b.y<y+height))
    placed.push({x,y,width,height})
  }
})

test('the optional sibling hop has its own dotted preview edge and affected endpoint',async()=>{
  const {loadEdges}=await import('./model.js')
  const {dash}=await import('./paint.js')
  const causes=[{records:['first','pivot','second'],links:['a','b']}]
  const hits=[{id:'second',depth:1,severity:'low' as const,channel:'load' as const,causes}]
  assert.deepEqual(loadEdges('first',{hits,suppressed:[],visits:2}),[
    {id:'load:second',from:'first',to:'second',style:'load',type:'LOAD',reliance:'to'}
  ])
  assert.deepEqual(loadEdges('first'),[])
  assert.equal(dash.load,'1 4')
  assert.equal(styleColors.load,'#b4199d')
})

test('historical link labels in the inspector include the stored disposition',async()=>{
  const {relationshipLabel}=await import('./model.js')
  const m=manifest.parse(sample)
  const record={kind:'record' as const,fields:{},basis:[],sources:[],version:1,status:'active' as const,author:'test',at:''}
  const graph=indexGraph({manifest:m,name:m.name,head:1,files:[],stale:[],records:[
    {...record,type:'Idea',id:'a',title:'A'},{...record,type:'Datum',id:'b',title:'B'}],
    links:[{id:'l',kind:'link',version:1,status:'proposed',from:'a',to:'b',type:'USES'}]},'all')
  assert.equal(relationshipLabel(m,graph.edges[0],'b'),'Used by · proposed')
  assert.equal(relationshipLabel(m,graph.edges[0],'a'),'Uses · proposed')
})
