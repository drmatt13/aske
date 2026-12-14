import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lexical, flat, vectorize, paired, noteSections, baselineWalk } from './controls.js'

test('controls preserve retrieval, stable order, paired observations and structural filters',()=>{
  const docs=['river port','port','bridge']
  assert.deepEqual(lexical(docs)('port'),[1,0])
  assert.deepEqual(flat(docs.map(vectorize))(vectorize('port'),0.5),[1,0])
  assert.equal(noteSections('A\n## B\n\nbody').length,2)
  assert.deepEqual(paired([1,1],[0,0]),[100,100])
  const edge={from:'a',to:'b',channel:'validity',reliance:'from'}
  for(const method of ['keyed','markdown','flat'] as const)
    assert.deepEqual(baselineWalk(method,[edge],new Map([['a',1],['b',2]]))('b'),['a'])
})
