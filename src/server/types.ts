import type {Graph} from '../engine/graph.js'
import type {Context,Link,Manifest,RecordRow} from '../engine/model.js'
import type {SourceFile} from '../engine/sources.js'
import type {planeView} from './planes.js'

export type GraphView={
  name:string
  head:number
  manifest:Manifest
  context?:Context
  records:RecordRow[]
  links:Link[]
  files:SourceFile[]
  stale:string[]
  area?:ReturnType<typeof planeView>
}
export type ImpactView=ReturnType<Graph['impact']>
