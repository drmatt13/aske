import type {VectorPlugin} from '../../engine/vectors.js'

export function magnitude(vector:Float32Array,dimensions?:number){
  if(!(vector instanceof Float32Array)||(dimensions!==undefined&&vector.length!==dimensions))
    throw Error('Unexpected vector dimensions')
  let square=0
  for(const x of vector)square+=x*x
  if(!Number.isFinite(square)||!square)throw Error('Expected a finite, nonzero vector')
  return Math.sqrt(square)
}

/** In-memory candidate index. The graph owns persistence and the abstention policy. */
export class Exact implements VectorPlugin {
  readonly id='exact'
  private rows:{id:string,vector:Float32Array,length:number}[]=[]

  async build(ids:string[],vectors:Float32Array[]){
    if(ids.length!==vectors.length||new Set(ids).size!==ids.length)throw Error('Expected one vector per unique ID')
    this.rows=ids.map((id,i)=>{
      const length=magnitude(vectors[i],vectors[0]?.length)
      return {id,vector:vectors[i].slice(),length}
    })
  }

  async search(query:Float32Array,k:number,filter?:(id:string)=>boolean){
    if(!Number.isSafeInteger(k)||k<1)throw Error('Expected a positive result limit')
    const norm=magnitude(query,this.rows[0]?.vector.length)
    const scores:{id:string,score:number}[]=[]
    for(const {id,vector,length} of this.rows){
      if(filter&&!filter(id))continue
      let dot=0
      for(let i=0;i<vector.length;i++)dot+=query[i]*vector[i]
      scores.push({id,score:Math.max(-1,Math.min(1,dot/(norm*length)))})
    }
    return scores.sort((a,b)=>b.score-a.score||(a.id<b.id?-1:a.id>b.id?1:0)).slice(0,k)
  }
}
