import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {command} from '../cli/index.js'
import {workspace} from '../engine/workspace.js'
test('case CLI imports both examples and preserves prior work on repeated creation',async t=>{
  const root=mkdtempSync(join(tmpdir(),'aske-cli-example-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const example=(id:string)=>command(['example',id,'--graphs',root])
  await example('oj')
  await example('faxon')
  await assert.rejects(example('oj'))
  assert.deepEqual(workspace(root).list(),['faxon','oj-simpson'])
  const g=workspace(root).open('oj-simpson')
  assert.equal(g.impact('docrec-glove-rockingham').hits.length,8)
  assert.equal(g.impact('docrec-glove-rockingham').suppressed.length,1)
})
