import {removeTask} from './mission.mjs'

// Calendar dates are local YYYY-MM-DD values. UTC arithmetic keeps day
// increments independent of local daylight-saving transitions.
const dayMs=86400000
export const plusDays=(date,n)=>new Date(Date.parse(date)+n*dayMs).toISOString().slice(0,10)
export const weekday=date=>new Date(date).getUTCDay()
export const dayNames=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
export function repeatLabel(days){
  if(!days.length)return 'Repeat'
  if(days.length===7)return 'Daily'
  if(days.join()==='1,2,3,4,5')return 'Weekdays'
  return days.map(n=>dayNames[n].slice(0,3)).join(', ')
}
export function firstDate(start,days){
  if(!start||!days.length)return ''
  return plusDays(start,Math.min(...days.map(n=>(n-weekday(start)+7)%7)))
}

// Keep a single template plus changed occurrences. An occurrence's ID always
// uses its original date, even when the user drags it to a different day.
export function expand(records,from,to,includeNext=false){
  const saved=new Set(records.map(t=>t.id))
  return records.flatMap(t=>{
    if(!t.repeat?.length)return [t]
    const {repeat,until,skipped=[],...template}=t
    const result=[]
    let date=firstDate(t.date>from?t.date:from,repeat)
    while(date&&(!until||date<=until)&&(date<=to||(includeNext&&!result.length))){
      const id=t.id+'@'+date
      if(!saved.has(id)&&!skipped.includes(date)){
        const occurrence={...template,id,date,seriesId:t.id,originalDate:date}
        if(t.deadline)occurrence.deadline=plusDays(t.deadline.slice(0,10),(Date.parse(date)-Date.parse(t.date))/dayMs)+t.deadline.slice(10)
        result.push(occurrence)
      }
      date=firstDate(plusDays(date,1),repeat)
    }
    return result
  })
}

export function deleteScheduled(records,item,whole=false){
  if(whole){
    const series=item.seriesId??item.id
    const belongs=id=>id===series||String(id).startsWith(series+'@')
    return records.filter(t=>!belongs(t.id)&&t.seriesId!==series)
      .map(t=>t.dependsOn?{...t,dependsOn:t.dependsOn.filter(id=>!belongs(id))}:t)
  }
  const remaining=removeTask(records,item.id)
  if(item.seriesId==null)return remaining
  return remaining.map(t=>t.id===item.seriesId?{...t,skipped:[...(t.skipped||[]),item.originalDate]}:t)
}
