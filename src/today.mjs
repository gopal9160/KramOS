import {blockers} from './mission.mjs'
import {minutes} from './rescue.mjs'

export function nextAction(tasks,today,minute){
  const ready=tasks.filter(t=>!t.done && (!t.date||t.date<=today) && !blockers(t,tasks).length)
  const later=ready.filter(t=>t.date===today&&t.time&&minutes(t.time)>minute)
    .sort((a,b)=>a.time.localeCompare(b.time))
  const available=ready.filter(t=>!t.date||!t.time||t.date<today||minutes(t.time)<=minute)
  const running=t=>t.time&&t.date===today&&minutes(t.time)+(t.duration||30)>minute
  const gap=later.length?minutes(later[0].time)-minute:Infinity
  const rank=t=>running(t)?0:t.started?1:(t.duration||30)>gap?5:t.deadline?.slice(0,10)<=today?2:t.date?3:4
  const task=available.sort((a,b)=>rank(a)-rank(b)||(a.deadline||'z').localeCompare(b.deadline||'z')||
    (a.priority||'P2').localeCompare(b.priority||'P2')||(a.date||'z').localeCompare(b.date||'z'))[0]
  if(!task||rank(task)===5) return later.length?{task:later[0],reason:'Starts at '+later[0].time,upcoming:true}:{}
  const reason=running(task)?'On your schedule now':task.started?'Already in progress':
    task.deadline?.slice(0,10)<=today?'Deadline approaching or overdue':task.date<today&&task.date?'Carried over':
    task.priority==='P1'?'High priority':!task.date?'From your inbox':'On your list today'
  return {task,reason}
}
