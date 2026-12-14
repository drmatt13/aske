export const sample={
  name:'example',format:'aske/2',
  levels:['Direction','Analysis','Grounding','Sources'].map((label,i)=>({label,types:['Goal','Idea','Datum','Extract'].slice(i,i+1)})),
  entities:['Entity'],execution:['Work'],
  records:{Goal:{},Idea:{},Datum:{fields:{speaker:{ref:'Entity'}}},Extract:{},Entity:{},Work:{}},
  links:{
    USES:{channel:'validity',reliance:'from',labels:['Uses','Used by']},
    HELPS:{channel:'support',reliance:'to',labels:['Helps','Helped by']},
    DISPUTES:{channel:'contest',reliance:'both',labels:['Disputes','Disputed by']},
    NAMES:{channel:'none',reliance:'none',labels:['Names','Named by'],to:['Entity']}
  }
}
export const record=(id:string,type='Datum')=>({id,type,title:id,kind:'record' as const})
export const link=(from:string,to:string,type='USES')=>({from,to,type,kind:'link' as const})
