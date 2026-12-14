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
