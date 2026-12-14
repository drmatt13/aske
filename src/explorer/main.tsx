import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {createHashHistory,createRootRoute,createRouter,RouterProvider} from '@tanstack/react-router'
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query'
import {ArrowLeft,BookOpen,ChevronDown,ChevronRight,CircleHelp,FileText,Layers,
  List,LoaderCircle,Network,RefreshCw,Search,TriangleAlert,X} from 'lucide-react'
import {Brand} from './Brand.js'
import {Planes} from './Planes.js'
import GraphScene from './Scene.js'
import {displayType,indexGraph,relationshipLabel,request,search,title,type Entry,type Indexed,type Scope} from './model.js'
import {styleColors} from './paint.js'
import type {GraphView,ImpactView} from '../server/types.js'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './style.css'

const route=createRootRoute({
  component:Explorer,
  validateSearch:(p:Record<string,unknown>)=>({
    graph:typeof p.graph==='string'?p.graph:undefined,record:typeof p.record==='string'?p.record:undefined
  })
})
const router=createRouter({routeTree:route,history:createHashHistory()})
declare module '@tanstack/react-router'{interface Register{router:typeof router}}
const queryClient=new QueryClient({defaultOptions:{queries:{staleTime:15000,retry:false,refetchOnWindowFocus:false}}})
const channels={validity:'Validity',support:'Support',contest:'Contest',load:'Load',none:'Navigation'} as const
const caption=(v:GraphView)=>String(v.context?.data.caption??v.context?.data.title??title(v.name))
type Group={ids:string[],label:string}
type Panel='help'|'context'|Group
function Notice({children,retry,busy=false}:{children:ReactNode,retry?:()=>void,busy?:boolean}){
  return <div role={retry?'alert':'status'} className="notice">
    {busy?<LoaderCircle className="spin"/>:retry?<TriangleAlert/>:<Layers/>}
    {children}
    {retry&&<button className="action" onClick={retry}><RefreshCw size={15}/>Try again</button>}
  </div>
}

function Rows({items,select}:{items:Entry[],select:(id:string)=>void}){
  return <div className="rows">{items.map(n=><button key={n.id} onClick={()=>select(n.id)}>
    <span><small>{displayType(n.type)} {n.stale&&<em>Stale</em>} {n.record?.status!=='active'&&n.record?.status}</small>
      {n.label}</span><ChevronRight size={16}/></button>)}</div>
}

function Inspector({node,graph,select,show,preview,run}:{node:Entry,graph:Indexed,select:(id:string)=>void,
  show:(name:string,id?:string)=>void,preview?:ImpactView,run:(p?:ImpactView)=>void}){
  const {record:r,file:f,id}=node
  const path='/'+graph.view.name
  const [checking,setChecking]=useState(false)
  const content=useQuery({queryKey:['content',path,id,graph.view.head],
    queryFn:({signal})=>request<{text?:string,markdown?:string}>(path+(f?'/files/':'/records/')+id,signal)})
  const audit=useQuery({queryKey:['impact',path,id,graph.view.head],
    queryFn:({signal})=>request<ImpactView>(path+'/impact/'+id+'?event=reject',signal),enabled:checking})
  useEffect(()=>{if(checking&&audit.data)run(audit.data)},[checking,audit.data,run])
  const links=graph.neighbors.get(id)??[]
  const hits=preview?.hits??[]
  return <>
    <small className="kind">{displayType(node.type)} · {r?.rejectedAt?'Rejected':r?.status??f?.status} {node.stale&&<em>Stale</em>}</small>
    <h2>{node.label}</h2>
    {r?.summary&&<p>{r.summary}</p>}
    {f&&<p>{f.size.toLocaleString()} bytes · {f.format} {f.language} {f.synthetic&&' · Synthetic source'}</p>}
    {r&&r.status==='active'&&!r.rejectedAt&&<button className="action impact-action" aria-pressed={checking}
      onClick={()=>{run(undefined);setChecking(!checking)}}><Network size={17}/>{checking?'Close impact preview':'What if I reject this?'}</button>}
    {checking&&audit.isPending&&<Notice busy>Checking dependencies…</Notice>}
    {checking&&audit.isError&&<Notice retry={()=>void audit.refetch()}>Preview unavailable</Notice>}
    {preview&&<section className="impact-results" aria-live="polite">
      <h3>{new Set(hits.map(h=>h.id)).size} flagged · {preview.suppressed.length} suppressed</h3>
      {hits.map(h=><button key={h.id+h.channel} onClick={()=>select(h.id)}>
        <small>{h.channel} · hop {h.depth} · {h.severity}</small>
        {graph.byId.get(h.id)?.label??h.id}
        <span>{h.causes.map(c=>c.records.join(' → ')).join('\n')}</span>
      </button>)}
      {!hits.length&&<p>No downstream review flags.</p>}
    </section>}
    {r?.basis.filter(p=>p.graph).map(p=><button key={p.graph+p.id} className="action"
      title="Open the current source record" onClick={()=>show(p.graph!,p.id)}>
      <ArrowLeft size={16}/>From {p.graph} · v{p.version}</button>)}
    {links.length>0&&<details className="link-list"><summary>{links.length} connections</summary>
      {links.map((e,i)=>{
        const other=e.from===id?e.to:e.from
        return <button key={e.id+i} onClick={()=>select(other)}><small style={{color:styleColors[e.style]}}>
          {relationshipLabel(graph.manifest,e,id)}</small>
          {graph.byId.get(other)?.label}</button>
      })}</details>}
    <h3><FileText size={15}/>{r?'Markdown':'Source text'}</h3>
    {r&&<code>{['active','proposed'].includes(r.status)?'records/'+r.type+'/'+id+'.md':'Historical rendering · '+id}</code>}
    {content.isLoading?<Notice busy>Loading file…</Notice>:content.isError?
      <Notice retry={()=>void content.refetch()}>Unable to read file</Notice>:
      <pre>{content.data?.markdown??content.data?.text??''}</pre>}
  </>
}

function Explorer(){
  const {graph:requested,record}=route.useSearch()
  const navigate=route.useNavigate()
  const catalog=useQuery({queryKey:['graphs'],queryFn:({signal})=>request<string[]>('',signal)})
  const names=catalog.data??[]
  const id=requested??names[0]
  const query=useQuery({queryKey:['graph',id],queryFn:({signal})=>request<GraphView>('/'+encodeURIComponent(id!),signal),enabled:!!id&&!!names.length})
  const view=query.data
  const [scope,setScope]=useState<Scope>('live')
  const [preview,setPreview]=useState<ImpactView>()
  const [panel,setPanel]=useState<Panel>()
  const [list,setList]=useState(false)
  const [allLinks,setAllLinks]=useState(false)
  const [term,setTerm]=useState('')
  const [finding,setFinding]=useState(false)
  const [cursor,setCursor]=useState(0)
  const input=useRef<HTMLInputElement>(null)
  const before=useRef<HTMLElement|null>(null)
  const drawer=useRef<HTMLElement>(null)
  const [graph,all]=useMemo(()=>view?[indexGraph(view,scope),indexGraph(view,'all')]:[undefined,undefined],[view,scope])
  const results=useMemo(()=>all?search(all.nodes,term).slice(0,8):[],[all,term])
  const selected=record&&all?.byId.get(record)||undefined
  const hideSearch=()=>{setFinding(false);setTerm('');input.current?.blur()}
  const go=(name:string,key?:string)=>{
    hideSearch()
    setPanel(undefined)
    setPreview(undefined)
    if(name!==id){setScope('live');setList(false)}
    else if(key&&!graph?.byId.has(key))setScope('all')
    void navigate({search:{graph:name,record:key}})
  }
  const select=(key:string)=>go(id!,key)
  const close=()=>{
    setPanel(undefined);setPreview(undefined)
    if(record)go(id!)
    before.current?.focus()
  }
  const showPanel=(next:Panel)=>{
    if(record)go(id!)
    setPanel(next)
  }
  useEffect(()=>{
    if(record&&all?.byId.has(record)&&!graph?.byId.has(record))setScope('all')
  },[record,all,graph])
  useEffect(()=>{
    if(!panel&&!record)return
    if(!drawer.current?.contains(document.activeElement))before.current=document.activeElement as HTMLElement
    drawer.current?.focus({preventScroll:true})
    drawer.current?.scrollTo(0,0)
  },[panel,record,view])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='/'&&e.target!==input.current||e.key.toLowerCase()==='k'&&(e.metaKey||e.ctrlKey)){
        e.preventDefault();input.current?.focus();input.current?.select();setFinding(true)
      }else if(e.key==='Escape'){
        if(finding)hideSearch()
        else close()
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const visible=graph?.nodes??[]
  const count=visible.filter(n=>n.record).length
  const opened=!!panel||!!selected
  return <div className="shell">
    <header>
      <Brand/>
      <div className="picker">
        <Layers size={17}/><span>{id??'Workspace'}</span><ChevronDown size={16}/>
        <select aria-label="Choose graph" value={id??''} onChange={e=>go(e.target.value)}>
          {names.map(n=><option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      <div className="search-wrap">
        <div className="search-input">
          <Search size={17}/>
          <input ref={input} aria-label="Search records" role="combobox" autoComplete="off"
            aria-expanded={finding} aria-controls="matches" aria-activedescendant={finding&&results[cursor]?'match-'+cursor:undefined}
            placeholder="Search records and files" value={term}
            onFocus={()=>{setFinding(true);setCursor(0)}} onBlur={()=>setFinding(false)}
            onChange={e=>{setTerm(e.target.value);setFinding(true);setCursor(0)}}
            onKeyDown={e=>{
              if(e.key==='Enter'&&results[cursor]&&!e.nativeEvent.isComposing)select(results[cursor].id)
              if(results.length&&['ArrowUp','ArrowDown'].includes(e.key)){
                e.preventDefault();setCursor((cursor+(e.key==='ArrowDown'?1:-1)+results.length)%results.length)
              }
            }}/>
          <kbd>/</kbd>
        </div>
        {finding&&<div id="matches" role="listbox" className="results">
          {results.map((n,i)=><button key={n.id} id={'match-'+i} role="option" aria-selected={cursor===i}
            onMouseDown={e=>e.preventDefault()} onClick={()=>select(n.id)}>
            <small>{displayType(n.type)} · {n.record?.status??'file'}</small>{n.label}</button>)}
          {!results.length&&<p>No matching records or files.</p>}
        </div>}
      </div>
      <nav aria-label="Views">
        <button aria-label="Graph" aria-pressed={!list} onClick={()=>setList(false)}><Network size={16}/><span>Graph</span></button>
        <button aria-label="List" aria-pressed={list} onClick={()=>setList(true)}><List size={17}/><span>List</span></button>
      </nav>
      <button className="help" aria-label="Keyboard shortcuts" onClick={()=>showPanel('help')}><CircleHelp size={19}/></button>
    </header>
    {catalog.isError?<Notice retry={()=>void catalog.refetch()}>Workspace unavailable</Notice>:
      catalog.isPending?<Notice busy>Opening workspace…</Notice>:!names.length?<Notice>
        <h2>No graphs yet</h2><p>Create a graph in this workspace, then refresh.</p><code>aske example oj</code>
        <button className="action" onClick={()=>void catalog.refetch()}>Refresh</button></Notice>:
      query.isError?<Notice retry={()=>void query.refetch()}>Couldn’t open {id}. Choose another graph or retry.</Notice>:
      !view||!graph||!all?<Notice busy>Loading {id}…</Notice>:
      <main>
        <div className="workspace">
          <Planes view={view} go={go}/>
          <div className="intro">
            <div><div className="heading"><h1>{caption(view)}</h1>
              {view.context&&<button title="Graph context" aria-label="Graph context" onClick={()=>showPanel('context')}><BookOpen size={18}/></button>}
            </div>
            <div className="meta">{count} of {view.records.length} records <i/> {graph.edges.filter(e=>e.link).length} links <i/> {visible.length-count} files
              {!!view.stale.length&&<button onClick={()=>{close();setScope('stale')}}><TriangleAlert size={13}/>{view.stale.length} stale</button>}</div>
            </div>
            <div className="filters">
              <label className="choice"><input type="checkbox" checked={allLinks} onChange={e=>setAllLinks(e.target.checked)}/>All links</label>
              <select aria-label="Record status" value={scope} onChange={e=>{close();setScope(e.target.value as Scope)}}>
                <option value="live">Live records</option>
                <option value="all">All statuses</option>
                <option value="stale">Stale only</option>
              </select>
            </div>
          </div>
          {!visible.length&&(list||scope==='stale')?<Notice>{scope==='stale'?'No stale records.':'No records or files in this view.'}</Notice>:
          list?<div className="directory"><Rows items={visible} select={select}/></div>:
          <GraphScene key={id} graph={graph} selected={selected?.id} preview={preview} allLinks={allLinks}
            onGroup={(ids,label)=>showPanel({ids,label})} onSelect={select}/>}
          <footer>
            {Object.entries(channels).map(([k,v])=><span key={k}><i className={k} style={{borderColor:styleColors[k as keyof typeof styleColors]}}/>{v}</span>)}
            <span><b/>Affected endpoint</span>
          </footer>
        </div>
        {opened&&<aside tabIndex={-1} ref={drawer} aria-label="Inspector">
          <div className="drawer-head"><span>{selected?'Record details':panel==='context'?'Graph context':panel==='help'?'Controls':'Contents'}</span>
            <button onClick={close} aria-label="Close panel"><X size={18}/></button></div>
          {selected?<Inspector key={selected.id} node={selected} graph={all} select={select} show={go}
            preview={preview} run={setPreview}/>:panel==='context'?<>
            <h2>{caption(view)}</h2><pre>{JSON.stringify(view.context?.data,null,2)}</pre></>:
            panel==='help'?<>
              <h2>Explore the graph</h2><p>Select a stack to open its records. Each mark represents one record. Amber rings mark stale inputs.</p>
              <p>Lines group matching links. A dot marks the endpoint that relies on the other. Turn on All links to include navigation.</p>
              <p><kbd>/</kbd> or <kbd>⌘ K</kbd> Search</p><p><kbd>↑ ↓</kbd> Choose a result</p><p><kbd>Enter</kbd> Open it</p>
              <p><kbd>Esc</kbd> Close the panel</p><p>Focus the graph and use arrow keys or drag to orbit. Hold Shift to pan. Use + and − to zoom and 0 to reset.</p>
            </>:panel&&<>
              <h2>{panel.label} <small>{panel.ids.length}</small></h2>
              <Rows items={panel.ids.map(id=>all.byId.get(id)!)} select={select}/>
            </>}
        </aside>}
      </main>}
  </div>
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><RouterProvider router={router}/></QueryClientProvider>)
