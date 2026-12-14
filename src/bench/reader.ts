import {reader,gradeReader,guidePacket,type Arm} from './acceptance.js'
import {authorPrompt,gradeAuthor} from './protocol.js'
type Response={answer:string,input:number,generated:number}
type Ask=(prompt:string,limit:number)=>Promise<Response>

export async function authorTrial(c:string[],arm:Arm,guide:string,order:number[],ask:Ask,validate:(raw:unknown)=>Parameters<typeof gradeAuthor>[1]){
  const task=authorPrompt(c)
  const evidence=guidePacket(arm,guide,task,order)
  const start=performance.now()
  const response=await ask((evidence?evidence+'\n\n':'')+task,1600)
  let valid=false,correct=false,error=''
  try{
    const parsed=validate(JSON.parse(response.answer))
    valid=true
    correct=gradeAuthor(valid,parsed,c)
  }catch(e){error=String(e).slice(0,500)}
  return {arm,domain:c[0],valid,correct,error,bytes:Buffer.byteLength(evidence),...response,ms:performance.now()-start}
}

export async function readTask(question:string,gold:string[],initial:string,ask:Ask,open?:(key:string)=>string){
  let seen=initial,calls=0,input=0,generated=0,answer:unknown=null
  const trace:Response[]=[]
  const start=performance.now()
  while(calls<(open?reader.calls:1)){
    const prompt=[question,reader.instruction,open&&calls<4?reader.tool:'',seen].join('\n')
    if(input+generated+Buffer.byteLength(prompt)+128+reader.reply>reader.ceiling)break
    const response=await ask(prompt,reader.reply)
    trace.push(response)
    calls++
    input+=response.input
    generated+=response.generated
    let data
    try{data=JSON.parse(response.answer)}catch{break}
    if(!open||calls===4+1||typeof data?.open!=='string'){
      answer=data?.answer; break
    }
    if(!/^item-[0-9a-f]{12}$/.test(data.open)||!seen.includes(data.open))break
    seen+='\n'+open(data.open)
  }
  return {...gradeReader(seen,gold,answer,input+generated,calls),trace,input,generated,calls,
    bytes:Buffer.byteLength(seen),ms:performance.now()-start}
}
