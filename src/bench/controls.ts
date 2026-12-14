// Frozen reference implementations for the non-science suites. Indexes are host data.
const terms=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu)??[]
const rank=(s:Map<number,number>)=>[...s.keys()].sort((a,b)=>s.get(b)!-s.get(a)!||a-b)
export function lexical(docs:string[]){
  const postings=new Map<string,Map<number,number>>()
  const lens=docs.map((d,i)=>{
    const words=terms(d)
    for(const w of words){
      if(!postings.has(w))postings.set(w,new Map())
      const list=postings.get(w)!
      list.set(i,1+(list.get(i)??0))
    }
    return words.length
  })
  const mean=lens.reduce((a,b)=>a+b,0)/lens.length||1
  return (query:string)=>{
    const scores=new Map<number,number>()
    for(const word of new Set(terms(query))){
      const list=postings.get(word)
      if(!list)continue
      const idf=Math.log(1+(docs.length-list.size+.5)/(list.size+.5))
      for(const [i,tf] of list)scores.set(i,(scores.get(i)??0)+idf*2.2*tf/(tf+1.2*(.25+.75*lens[i]/mean)))
    }
    return rank(scores)
  }
}
export function vectorize(text:string){
  const v=new Float32Array(256)
  for(const t of terms(text)){
    let h=2166136261
    for(let j=0;j<t.length;j++)h=Math.imul(h^t.charCodeAt(j),16777619)
    for(let j=0;j<4;j++){h^=h<<13;h^=h>>>17;h^=h<<5;v[(j<<6)+(h&63)]++}
  }
  return v
}
function norm(v:ArrayLike<number>){
  let s=0
  for(let j=0;j<v.length;j++)s+=v[j]*v[j]
  return Math.sqrt(s)||1
}
export function flat(rows:ArrayLike<number>[]){
  const norms=rows.map(norm)
  return (q:ArrayLike<number>,floor=-1,allowed=(i:number)=>true)=>{
    const scores=new Map<number,number>(), length=norm(q)
    rows.forEach((v,i)=>{
      if(!allowed(i))return
      let dot=0
      for(let j=0;j<v.length;j++)dot+=q[j]*v[j]
      const cos=dot/(norms[i]*length)
      if(cos>=floor)scores.set(i,cos)
    })
    return rank(scores)
  }
}
export function noteSections(text:string){
  return text.trim().split(/\n(?=## )/)
}
export function paired(a:number[],b:number[]){
  let state=122333
  if(!a.length||a.length!==b.length)throw Error('unpaired')
  const trials=Array.from({length:5000},()=>{
    let s=0
    for(let j=0;j<a.length;j++){
      state=(1664525*state+1013904223)>>>0
      const i=Math.floor(a.length*state/4294967296)
      s+=a[i]-b[i]
    }
    return 100*s/a.length
  }).sort((x,y)=>x-y)
  return [trials[124],trials[4874]]
}

type Edge={from:string,to:string,channel:string,reliance:string}
export function baselineWalk(method:'none'|'keyed'|'markdown'|'flat',edges:Edge[],levels:Map<string,number>){
  // IDs are supplied. Every nonempty store gets a metadata index over the same edges.
  const byInput=new Map<string,{target:string,support:boolean}[]>()
  const inputs=new Map<string,Set<string>>()
  function join(input:string,target:string,support:boolean){
    if(!levels.get(target)||!levels.get(input)||levels.get(target)!>levels.get(input)!)return
    if(!byInput.has(input))byInput.set(input,[])
    byInput.get(input)!.push({target,support})
    if(support){
      if(!inputs.has(target))inputs.set(target,new Set())
      inputs.get(target)!.add(input)
    }
  }
  if(method!=='none')for(const e of edges){
    if(e.channel==='none')continue
    if(['from','both'].includes(e.reliance))join(e.to,e.from,e.channel==='support')
    if(['to','both'].includes(e.reliance))join(e.from,e.to,e.channel==='support')
  }
  return (origin:string)=>{
    const hits=new Set<string>(), seen=new Set([origin])
    const queue=[{id:origin,d:0}]
    let visits=0
    for(const {id,d} of queue)if(d<3)for(const {target,support} of byInput.get(id)??[]){
      if(++visits>100000)throw Error('visit limit')
      if(target!==origin&&(!support||inputs.get(target)!.size<3))hits.add(target)
      if(!seen.has(target)){seen.add(target);queue.push({id:target,d:d+1})}
    }
    return [...hits]
  }
}
