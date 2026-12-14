import assert from 'node:assert/strict'
import {presets, crashPoints, controls} from './protocol.js'
import {lexical,noteSections} from './controls.js'

type Observation={
  kills:{point:string, delta:number, during:number,retry:number,occurrences:number}[],
  live:string,replayed:string,original:string,rebuilt:string,
  outcomes:unknown[],copy:unknown[],before:number,after:number,
  links:number[],walks:unknown[],renamed:unknown[],pathsRejected:boolean[],
  symlinksRejected:boolean[],staleFile:string,items:string[],emptyDirs:string[],corruptThrows:boolean
}
export function assessStorage(s:Observation){
  assert.deepEqual(s.kills,crashPoints.map(point=>{
    const delta=Number(point==='after')
    return {point,delta,during:delta,retry:1,occurrences:1}
  }))
  assert.ok(s.live&&s.original&&s.outcomes.length>=3&&s.walks.length>=6)
  assert.equal(s.replayed,s.live)
  assert.equal(s.rebuilt,s.original)
  assert.deepEqual(s.outcomes,s.copy)
  assert.equal(s.before,s.after)
  assert.deepEqual(s.links,[2])
  assert.deepEqual(s.walks,s.renamed)
  assert.ok(s.pathsRejected.length>=9 && s.pathsRejected.every(Boolean))
  assert.ok(s.symlinksRejected.length>=2 && s.symlinksRejected.every(Boolean))
  assert.match(s.staleFile,/version 1.*now version 2/i)
  assert.ok(s.items.includes('log.jsonl') && s.items.includes('records') && s.items.includes('sources'))
  assert.deepEqual(s.items.filter(i=>!['graph.json','log.jsonl','records','sources','vectors','context.md'].includes(i)),[])
  assert.deepEqual(s.emptyDirs,[])
  assert.ok(s.corruptThrows)
  return true
}
export function assessPreset(p:{name:string,head:number,chunkCount:number,walk:string[],stale:string[],analysis:string,
  entity:string,work:string,types:string[],bands:string[],markdown:string,execution:string[],entities:string[],hashBefore:string,hashAfter:string}){
  assert.ok(presets.includes(p.name)&&p.head>0&&p.chunkCount>0)
  assert.ok(p.walk.includes(p.analysis)&&p.stale.includes(p.analysis)&&!p.walk.includes(p.entity))
  assert.ok(p.markdown.includes(p.analysis))
  assert.deepEqual(p.bands,p.types)
  assert.equal(p.types.length,4)
  assert.ok(p.execution.includes(p.work)&&p.entities.includes(p.entity))
  assert.ok(p.hashBefore&&p.hashAfter===p.hashBefore)
  return true
}

export type Arm = typeof controls[number]|'aske'
export const arms:Arm[]=['aske',...controls]
export function guidePacket(arm:Arm,readme:string,prompt:string,vectorOrder:number[]){
  const sections=noteSections(readme)
  const indexes=arm==='none'?[]:arm==='aske'?sections.map((_,i)=>i)
    :arm==='markdown'?lexical(sections)(prompt):arm==='flat'?vectorOrder
    :sections.flatMap((s,i)=>/manifest|preset|schema/i.test(s.split('\n')[0])?[i]:[])
  let result=''
  for(const i of indexes){
    const attempt=result+(result?'\n':'')+sections[i]
    if(Buffer.byteLength(attempt)<=12000)result=attempt
  }
  return result
}
export const reader = {
  ceiling:8192,reply:160,calls:5,
  instruction:'Return the terminal code as {"answer":"code"} or {"answer":null} if missing.',
  tool:'You may instead return {"open":"item-id"} to open one file per turn, up to four times.'
}
export function gradeReader(seen:string,chain:string[],answer:unknown,total:number,calls:number){
  assert.ok(calls<=reader.calls&&total<=reader.ceiling)
  return {complete:chain.every(c=>seen.includes(c)),correct:answer===chain.at(-1)}
}
