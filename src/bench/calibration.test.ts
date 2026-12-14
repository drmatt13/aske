import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ablate, density, meanReach} from './protocol.js'

test('reference diagnostic varies only the number of other supports at the final gate',()=>{
  const ranks=new Map([['a',4],['b',4],['c',3],['d',1]])
  const links=['a','b'].map(from=>({from,to:'c',channel:'support',reliance:'to'}))
  links.push({from:'d',to:'c',reliance:'from',channel:'validity'})
  assert.deepEqual(ablate('a',links,ranks),[3,3,2,2,2,2])
  assert.deepEqual(ablate('a',links,ranks,1),[3,3,2,2,2,1])
  assert.equal(meanReach([['x','x'],[],['x','y']]),1)
  assert.equal(density('dev').edges.length,590)
})
