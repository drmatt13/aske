import {test} from 'node:test'
import assert from 'node:assert/strict'
import {b6} from './research.js'

test('B6 flags every transitive dependent and ignores a merely related result on reissue',()=>{
  const input={role:'input' as const,id:'sample',version:1,text:'Batch',data:[1],basis:[]}
  const chain=['sample','a','b','result']
  const trial=b6({
    nodes:[input,...chain.slice(1).map((id,i)=>({role:'stage' as const,id,text:'Audit',version:1,basis:[{id:chain[i],version:1}]})),
      {role:'result',id:'other',version:1,text:'Unrelated',basis:[]}],
    links:[...chain.slice(1).map((to,i)=>({from:chain[i],to,kind:'validity' as const})),
      {from:'sample',to:'other',kind:'none'}]
  })
  try{
    assert.deepEqual([...trial.change({...input,version:2})].sort(),chain.slice(1))
    assert.equal(trial.get('other'),'Unrelated')
  }finally{trial.close()}
})

test('B3 stores code bytes and uses only shared history vectors, matched filters and floor',async()=>{
  const {b3}=await import('./research.js')
  const common={signal:'dwell',regime:'mixed',horizon:'1 day',failed:true,text:'Trial failure',
    code:'# One\n# Two\n# Three',vector:Float32Array.of(1,0)}
  const trial=await b3({history:[{...common,id:'base'},{...common,id:'other',regime:'rising',vector:Float32Array.of(0,1)}]})
  try{
    assert.equal(trial.code('base'),common.code)
    assert.equal(await trial.lookup({...common,floor:.55}),'base')
    assert.equal(await trial.lookup({...common,floor:.55,horizon:'novel'}),null)
    assert.equal(await trial.lookup({...common,floor:.55,vector:Float32Array.of(0,1)}),null)
  }finally{trial.close()}
})
