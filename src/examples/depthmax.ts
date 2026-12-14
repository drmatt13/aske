import {Graph} from '../engine/graph.js'
import {address,preset} from '../engine/workspace.js'
import type {Locator} from '../engine/sources.js'

// These synthetic programs are source bytes only. No interpreter is involved.
const pipeline=[
  '# Relative volume, prototype',
  'def feature(volumes, window):',
  '    baseline = sum(volumes[-window:]) / window',
  '    return volumes[-1] / max(1, baseline)',
  ''
].join('\n')
const replay=[
  '# Synthetic replay with a fixed round-trip cost',
  'def backtest(rows, cost):',
  '    selected = [r for r in rows if r.ratio > 2]',
  '    return [r.forward_return - cost for r in selected]',
  ''
].join('\n')

export function depthmax(root:string){
  const roles=['Private','Department','Project','Institutional']
  const names=['depthmax-private-scout','depthmax-dept-microstructure','depthmax-project-volume','depthmax-institutional']
  const labels=['Discovery notebook','Microstructure desk','Volume study','Institutional findings']
  const graphs=names.map((name,i)=>{
    const g=Graph.create(address(root,name),preset('research',name),{author:'governance'})
    g.commit([{kind:'context',data:{title:labels[i],knowledgePlane:roles[i],workspace:'DepthMax Labs',
      planes:names.map((graph,j)=>({graph,label:roles[j]})),
      summary:'Synthetic observations only. Retain failures and check data availability before reusing results.'}}],{author:'governance'})
    return g
  })
  const [scout,desk,study,institution]=graphs
  const pin=(id:string)=>({id,version:1})
  const row=(id:string,type:string,title:string,inputs:string[]=[],sources:Locator[]=[])=>({
    kind:'record',id,type,title,basis:inputs.map(pin),sources
  })
  const link=(from:string,type:string,to:string,note:string)=>({kind:'link',from,type,to,note})

  const intake=scout.ingest('auction.txt',Buffer.from('SIM-1 · Synthetic auction\n09:40 · 2.4 times the trailing volume\n'),{synthetic:true,author:'scout'})
  scout.commit([
    row('security','Security','SIM-1'),
    row('auction','Extract','Opening auction log',[intake.id],[scout.line(intake.id,1,2)]),
    row('volume','Observation','Unusual volume ten minutes after open',['auction']),
    row('investigate','ResearchProposal','Check the auction baseline',['volume']),
    link('volume','DERIVED_FROM','auction','Volume comes from the auction log.'),
    link('volume','INVOLVES','security','Fictional instrument.'),
    link('investigate','DEPENDS_ON','volume','The observation triggered the question.')
  ],{author:'scout'})
  scout.promote('volume',desk,{author:'scout'})
  desk.commit([
    row('catalyst','MarketCatalyst','No scheduled announcement in the simulated window'),
    row('sentiment','Observation','No matching narrative in the simulated feed'),
    row('pattern','TradingPattern','Queue depth rises after a volume spike',['volume','sentiment','catalyst']),
    row('measure','ResearchProposal','Measure lead time before the queue changes',['pattern']),
    link('volume','SUPPORTS','pattern','The alert precedes the candidate pattern.'),
    link('pattern','DEPENDS_ON','sentiment','The claim conditions on an uneventful feed.'),
    link('pattern','DEPENDS_ON','catalyst','The window excludes scheduled announcements.'),
    link('measure','DEPENDS_ON','pattern','Test the observation out of sample.')
  ],{author:'microstructure'})
  desk.promote('pattern',study,{author:'research-lead'})
  // A later revision stays inside the private graph. The desk checks its pin on read.
  scout.commit([{kind:'record',id:'volume',summary:'The first interval included a late print. Recheck the window.'}],{author:'scout'})

  const code={language:'python',synthetic:true,author:'feature-engineering'}
  const feature=study.ingest('feature.py',Buffer.from(pipeline),code)
  const backtest=study.ingest('backtest.py',Buffer.from(replay),{...code,author:'backtesting'})
  const span=study.line(feature.id,2,4),script=study.line(backtest.id,2,4)
  const conditions={signal:'relative volume',horizon:'5 minutes',regime:'thin opening auction'}
  study.commit([
    row('feature-source','CodeSpan','Relative volume function',[feature.id],[span]),
    row('replay-source','CodeSpan','Cost-adjusted replay',[backtest.id],[script]),
    row('regime','MarketRegime','Thin opening auction'),
    row('indicator','Indicator','Relative volume'),
    row('hypothesis','Hypothesis','Volume shocks precede a queue reversal',['pattern','regime']),
    {...row('window-skill','Skill','Build a trailing volume baseline',[feature.id],[span]),
      fields:{contract:'Input history ends strictly before each decision.',procedure:'Exclude the decision interval.'}},
    row('protocol','Methodology','Walk forward with frozen windows',[backtest.id],[script]),
    link('hypothesis','DERIVED_FROM','pattern','Quantify the proposed effect.'),
    link('hypothesis','DEPENDS_ON','regime','The signal is conditional on liquidity.'),
    link('window-skill','DERIVED_FROM','feature-source','Audit the baseline window.'),
    link('window-skill','INVOLVES','indicator','Use a relative measure.'),
    link('protocol','DERIVED_FROM','replay-source','Apply costs on each selected row.')
  ],{author:'feature-engineering'})
  study.commit([
    {...row('trial','Experiment','Replay 01 · volume window',[feature.id,backtest.id,'regime'],[span,script]),
      fields:{...conditions,outcome:'failed',conditions:'Synthetic 40-session sample. Baseline window 8, cost 12 bps.'}},
    {...row('result','ExperimentResult','Apparent improvement disappears after costs',['trial']),
      fields:{...conditions,outcome:'failed'}},
    link('hypothesis','TESTED_BY','trial','The run tests the conditional signal.'),
    link('trial','DEPENDS_ON','feature-source','Use recorded feature bytes.'),
    link('trial','DEPENDS_ON','replay-source','Use recorded simulation bytes.'),
    link('result','DERIVED_FROM','trial','Results of replay 01.')
  ],{author:'backtesting'})
  study.commit([
    {...row('validation','Validation','Independent audit finds window overlap',['trial','result',feature.id],[span]),
      fields:{...conditions,outcome:'invalid'}},
    {...row('failure','Failure','Retain this negative result',['validation','regime']),
      fields:{...conditions,outcome:'failed',reason:'The decision interval also enters its own baseline. Costs erase the apparent gain.'}},
    {...row('finding','Finding','The prototype cannot establish a predictive effect',['validation','regime','result',feature.id],[span]),
      fields:{...conditions,confidence:'limited',outcome:'invalid'}},
    link('validation','DERIVED_FROM','trial','Audit the original run.'),
    link('failure','DERIVED_FROM','validation','Preserve conditions and cause.'),
    link('hypothesis','INVALIDATED_BY','validation','The evidence is insufficient.'),
    link('finding','VALIDATED_BY','validation','Independent timing check.'),
    link('finding','DEPENDS_ON','regime','Repeat the check under a new regime.'),
    link('result','SUPPORTS','finding','Cross-check the apparent gain.')
  ],{author:'independent-validation'})
  study.commit([
    row('hold','Decision','Hold the model comparison until the timing audit passes',['finding']),
    {...row('rerun','ResearchProposal','Retest with a strictly lagged window',['failure']),fields:conditions},
    link('hold','DEPENDS_ON','finding','The model comparison needs admissible features.'),
    link('rerun','DEPENDS_ON','failure','Require an independent replay of the fix.')
  ],{author:'forensics'})
  study.promote('finding',institution,{author:'governance'})
  institution.commit([
    row('timing-policy','Decision','Require explicit feature cutoffs before comparison',['finding']),
    link('timing-policy','DEPENDS_ON','finding','Retain the failed experiment as a regression case.')
  ],{author:'governance'})
  study.ingest('feature.py',Buffer.from(pipeline.replace('volumes[-window:]','volumes[-window-1:-1]')),code)
  return graphs
}
