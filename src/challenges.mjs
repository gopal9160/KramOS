import {plusDays} from './repeat.mjs'

export const roundAmount=n=>Math.round(n*100)/100

export const trackingModes={
  tasks:'Linked tasks · 1 per completion',
  hours:'Focus hours',
  minutes:'Focus minutes',
  sessions:'Focus sessions',
  manual:'Manual only'
}
export const targetKey=(row,t)=>JSON.stringify([String(row.id),String(t.id)])
export function targetOptions(challenges){
  return challenges.flatMap(c=>(c.targets||[]).filter(t=>t.tracking!=='manual').map(t=>({
    key:targetKey(c,t),label:c.title+' · '+t.title,mode:t.tracking||'tasks',
    linkedOnly:!!t.linkedOnly,start:c.start,end:plusDays(c.start,c.days-1)
  })))
}
export function focusLinks(options,task){
  return options.filter(o=>o.mode!=='tasks'&&(!o.linkedOnly||task?.targetLinks?.includes(o.key))).map(o=>o.key)
}

// Rebuild from saved occurrences and finished timers. Undo, deletion and sync
// all use the same records, without writing extra increments to the manual log.
export function automaticProgress(options,records,sessions){
  const byKey=new Map(options.map(o=>[o.key,o]))
  const totals=new Map()
  function credit(row,date,focus){
    for(const key of new Set(row.targetLinks||[])){
      const o=byKey.get(key)
      if(!o||!date||date<o.start||date>o.end||focus===(o.mode==='tasks'))continue
      const value=o.mode==='hours'?row.minutes/60:o.mode==='minutes'?row.minutes:1
      if(!totals.has(key))totals.set(key,{})
      const days=totals.get(key)
      days[date]=(days[date]||0)+value
    }
  }
  for(const t of records)if(t.done&&!t.repeat?.length)credit(t,t.completedOn,false)
  for(const session of sessions)credit(session,session.date,true)
  return totals
}

export function targetStats(target,date,automatic={}){
  const sum=log=>Object.entries(log).reduce((n,[day,value])=>day<=date?n+value:n,0)
  const total=roundAmount(sum(target.log)+sum(automatic))
  const percent=total>=target.goal?100:Math.floor(Math.round(total*100)*100/Math.round(target.goal*100))
  return {key:'target/'+target.id,kind:'target',title:target.title,goal:target.goal,
    amount:roundAmount((target.log[date]||0)+(automatic[date]||0)),total,percent}
}

export function logTarget(row,id,date,amount,today){
  if(!date||date<row.start||date>today||date>plusDays(row.start,row.days-1)||
    !Number.isFinite(amount)||amount<0||amount>9999999)return row
  return {...row,targets:row.targets.map(target=>{
    if(target.id!==id)return target
    const log={...target.log,[date]:roundAmount(amount)}
    if(!log[date])delete log[date]
    return {...target,log}
  })}
}

export function challengeStats({start,days,checks},today){
  const end=plusDays(start,days-1)
  const day=1+Math.round((Date.parse(today)-Date.parse(start))/86400000)
  const logged=new Set(checks.filter(d=>d<=today))
  let run=0,best=0,current=0
  for(let i=0;i<Math.min(days,day);i++){
    const date=plusDays(start,i)
    if(logged.has(date))run++
    else if(date!==today)run=0
    best=Math.max(best,run)
  }
  if(today<=end)current=run
  const count=logged.size
  const state=count===days?'Completed':today<start?'Upcoming':today>end?'Ended':'Active'
  return {end,day,count,best,current,state,checked:logged.has(today)}
}

export function checkDay(item,date,today){
  if(date<item.start||date>today||date>plusDays(item.start,item.days-1))return item
  const checks=item.checks.includes(date)?item.checks.filter(d=>d!==date):[...item.checks,date].sort()
  return {...item,checks}
}
