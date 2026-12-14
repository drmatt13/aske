import {Graph} from '../engine/graph.js'
import {address,preset} from '../engine/workspace.js'
import type {Locator} from '../engine/sources.js'

export const domains=['software','ml','biomedical','business','investigation']
type Item=[type:string,title:string,fields?:Record<string,unknown>]
type Example={
  title:string
  goal:Item
  analysis:Item
  evidence:Item
  subject:Item
  work:Item
  source:[type:string,name:string,title:string,text:string,reliability?:string]
}

const examples:Record<string,Example>={
  software:{
    title:'Catalog export regression',
    goal:['Requirement','Keep leading zeroes in exported item codes',{acceptance:'The item code 007 must remain 007.'}],
    analysis:['Decision','Preserve padding by trimming the original string',{confidence:'high'}],
    evidence:['TestResult','The export changed 007 to 7',{outcome:'failed',environment:'Fixture build 12'}],
    subject:['Service','Catalog exporter'],
    work:['Change','Preserve padding and rerun the export test'],
    source:['LogExtract','export.log','Export regression log','Build 12 · export padded SKU · expected "007", observed "7".']
  },
  ml:{
    title:'Synthetic label comparison',
    goal:['ResearchQuestion','Does the classifier reach 80% validation accuracy?'],
    analysis:['Finding','Nine of twelve is below the threshold',{confidence:'moderate',rationale:'The validation split contains only twelve items.'}],
    evidence:['Run','Trial 04 matched nine validation labels',{split:'validation',seed:41}],
    subject:['Dataset','Tile labels'],
    work:['ExperimentPlan','Repeat on an independent split',{criterion:'At least 80% exact matches'}],
    source:['RunLog','trial.log','Trial 04 evaluation log','Trial 04 · Tile labels v2 · Prism v3 · validation · seed 41 · 9/12 exact matches.']
  },
  biomedical:{
    title:'Synthetic visit register',
    goal:['ResearchObjective','Check the completeness of the visit index'],
    analysis:['Assessment','One scheduled visit has no indexed form',{confidence:'moderate',rationale:'The register may lag behind filing.'}],
    evidence:['Observation','Three forms are indexed for four scheduled visits',{credibility:'reported'}],
    subject:['Subject','Simulated subject S-07'],
    work:['Protocol','Reconcile index entries against the form count'],
    source:['Extract','visit-index.txt','Mock study register','Simulation S-07 · four scheduled visits · forms indexed for visits 1, 2 and 4.','Signed register copy']
  },
  business:{
    title:'Catalog pilot review',
    goal:['Objective','Assign owners to every pilot listing'],
    analysis:['Assessment','Ten listings still need an owner',{confidence:'high'}],
    evidence:['Metric','Thirty of forty listings have owners',{value:75,unit:'percent',period:'Pilot week 1'}],
    subject:['Product','Sample catalog'],
    work:['Initiative','Assign the remaining ten listings'],
    source:['Extract','pilot.txt','Pilot ownership report','Week 1 · 40 listings in the sample catalog · 30 assigned to an owner.']
  },
  investigation:{
    title:'Stage prop inventory inquiry',
    goal:['CaseObjective','Establish whether prop crate 41 was returned'],
    analysis:['Assessment','The register alone cannot confirm return',{confidence:'low',rationale:'The return entry has no date or signature.'}],
    evidence:['Report','Crate 41 has an unsigned return entry',{credibility:'3'}],
    subject:['Location','Fictional theater prop room'],
    work:['Tasking','Compare the entry with the inventory count'],
    source:['DocumentExtract','register.txt','Prop room register','Crate 41 · return marked · date blank · signature blank.','B']
  }
}

/** Each example is synthetic. The pins describe inputs to a particular
 * decision. Recognition of a named entity carries no such dependency. */
export function domain(root:string,name:string):Graph{
  if(!domains.includes(name))throw Error('Unknown domain '+name)
  const ex=examples[name]
  const writer={author:'example-reviewer'}
  const g=Graph.create(address(root,name),preset(name,name),writer)
  const rows:unknown[]=[{kind:'context',data:{title:ex.title,summary:'Synthetic example for review.'}}]
  function record(id:string,[type,title,fields={}]:Item,inputs:string[]=[],sources:Locator[]=[]){
    rows.push({kind:'record',id,type,title,fields,sources,basis:inputs.map(id=>({id,version:1}))})
  }
  function link(from:string,type:string,to:string){
    rows.push({kind:'link',from,type,to})
  }
  function source(id:string,[type,filename,title,text,reliability]:Example['source'],fields={},language?:string){
    const f=g.ingest(filename,Buffer.from(text),{...writer,synthetic:true,language,reliability})
    record(id,[type,title,fields],[f.id],[g.line(f.id,1,1)])
    return f.id
  }

  source('source',ex.source)
  const subject=name==='ml'?'dataset':'subject'
  const evidence=name==='ml'?'run':name==='software'?'test':'evidence'
  record(subject,ex.subject)
  const inputs=['source']
  if(name==='software'){
    const code=source('formatter',['CodeSpan','sku.js','Item code formatter',
      'export const sku = raw => String(Number(raw))'],{},'javascript')
    inputs.push('formatter',code)
    link('test','DEPENDS_ON','formatter')
    link('goal','TESTED_BY','test')
  }
  if(name==='ml'){
    record('model',['Model','Prism classifier'])
    // A completed run relies on the exact card revisions and file bytes.
    // The next experiment plan remains independently editable.
    for(const id of ['dataset','model']){
      const data=id==='dataset'
      const revision=data?'v2':'v3'
      const file=source(id+'-card',[data?'DatasetCard':'ModelCard',id+'.txt',
        data?'Tile labels v2':'Prism v3',data?'Tile labels v2 · 12 synthetic tiles held out for validation.':
          'Prism v3 · fixed synthetic tile classifier.'],{[id]:id,revision})
      inputs.push(id+'-card',file)
      link(id+'-card','INVOLVES',id)
      link('run','DEPENDS_ON',id+'-card')
    }
    link('run','INVOLVES','model')
    link('goal','TESTED_BY','run')
  }

  record(evidence,ex.evidence,inputs)
  record('analysis',ex.analysis,[evidence])
  record('goal',ex.goal,['analysis'])
  record('work',ex.work,['analysis'])
  link(evidence,'DEPENDS_ON','source')
  link(evidence,'INVOLVES',subject)
  link(evidence,'SUPPORTS','analysis')
  link('goal','DEPENDS_ON','analysis')
  link('work','DEPENDS_ON','analysis')
  g.commit(rows,writer)
  return g
}
