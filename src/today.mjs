import {blockers} from './mission.mjs'
import {minutes,dueBy,deadlineTime} from './rescue.mjs'
import {expand,plusDays} from './repeat.mjs'

// The list normally starts today. Keep a generated overnight occurrence
// visible until it ends without bringing back every missed recurring task.
export function taskList(records,today,minute){
  const rows=expand(records,today,plusDays(today,1),true)
  const yesterday=plusDays(today,-1)
  const overnight=expand(records,yesterday,yesterday).filter(t=>
    t.originalDate===yesterday&&t.time&&minutes(t.time)+(t.duration||30)>1440+minute&&
    !records.includes(t))
  return [...overnight,...rows]
}

export function nextAction(tasks,today,minute,events=[]){
  // Google rows are already split at local midnight. A free event or
  // all-day reminder is not a timed appointment.
  const busy=events.filter(t=>t.busy&&t.time&&t.date===today&&minutes(t.time)+t.duration>minute)
    .sort((a,b)=>a.time.localeCompare(b.time))
  const appointment=busy[0]
  if(appointment&&minutes(appointment.time)<=minute)return {appointment,upcoming:false}
  const ready=tasks.filter(t=>!t.done && (!t.date||t.date<=today) && !blockers(t,tasks).length)
  const later=ready.filter(t=>t.date===today&&t.time&&minutes(t.time)>minute)
    .sort((a,b)=>a.time.localeCompare(b.time))
  const available=ready.filter(t=>!t.date||!t.time||t.date<today||minutes(t.time)<=minute)
  const yesterday=plusDays(today,-1)
  const running=t=>t.time&&(t.date===today||t.date===yesterday)&&
    minutes(t.time)+(t.duration||30)>minute+(t.date===yesterday?1440:0)
  const googleFirst=appointment&&(!later.length||appointment.time<later[0].time)
  const next=googleFirst?appointment:later[0]
  const gap=next?minutes(next.time)-minute:Infinity
  const rank=t=>running(t)?(t.meeting||t.fixed?-1:0):(t.duration||30)>gap?5:t.started?1:dueBy(t,today)?2:t.date?3:4
  const task=available.sort((a,b)=>rank(a)-rank(b)||(deadlineTime(a)||'z').localeCompare(deadlineTime(b)||'z')||
    (a.priority||'P2').localeCompare(b.priority||'P2')||(a.date||'z').localeCompare(b.date||'z'))[0]
  if(!task||rank(task)===5){
    if(googleFirst&&(task||later.length))return {appointment,upcoming:true}
    return later.length?{task:later[0],reason:'Starts at '+later[0].time,upcoming:true}:{}
  }
  const reason=running(task)?'On your schedule now':task.started?'Already in progress':
    dueBy(task,today)?'Deadline approaching or overdue':task.date<today&&task.date?'Carried over':
    task.priority==='P1'?'High priority':!task.date?'From your inbox':'On your list today'
  return {task,reason}
}
