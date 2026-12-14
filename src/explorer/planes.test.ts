import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {depthmax} from '../examples/depthmax.js'
import {workspace} from '../engine/workspace.js'
import {planeView} from '../server/planes.js'
test('all four switch positions show actual promotion pins, never central record names',t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-plane-layout-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const graphs=depthmax(root)
  for(const graph of graphs){
    const result=planeView(graph,workspace(root).peer)
    assert.deepEqual(result?.planes.map(p=>p.label),['Private','Department','Project','Institutional'])
    assert.deepEqual(result?.promotions.map(p=>[p.id,p.version,p.stale]),[['volume',1,true],['pattern',1,false],['finding',1,false]])
  }
})
