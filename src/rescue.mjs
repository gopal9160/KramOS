import {blockers} from './mission.mjs'
import {expand,plusDays} from './repeat.mjs'

// Only carry yesterday's generated entries into the preview if they can
// reserve time after midnight. Ordinary overdue tasks already exist in records.
export function planningTasks(records,today){
  const yesterday=plusDays(today,-1)
  return expand(records,yesterday,today).filter(t=>
    t.originalDate!==yesterday || t.fixed || t.meeting || records.includes(t))
}

export function mergePlan(records,tasks,plan,tomorrow){
  const updates=new Map()
  const originals=new Map(tasks.map(t=>[t.id,t]))
  for(const task of applyPlan(tasks,plan,tomorrow)){
    const old=originals.get(task.id)
    if(!old || task.date!==old.date || task.time!==old.time || task.duration!==old.duration)
      updates.set(task.id,task)
  }
  const next=records.map(t=>{
    const update=updates.get(t.id)
    updates.delete(t.id)
    return update||t
  })
  return [...next,...updates.values()]
}
// All intervals are local minutes, inclusive at the start, exclusive at the end.
export function minutes(time) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export function clock(n) {
  return [Math.floor(n / 60), n % 60].map(x => String(x).padStart(2,'0')).join(':')
}

// An empty datetime-local input is saved as ''. Only a real date can be due.
export function dueBy(task,today){
  return !!task.deadline && task.deadline.slice(0,10)<=today
}
export function deadlineTime(task){
  if(!task.deadline)return ''
  return task.deadline.length===10?task.deadline+'T23:59':task.deadline
}

export function freeSlots(start, end, busy) {
  const gaps = []
  let cursor = start
  for (const block of [...busy].sort((a,b) => a.start - b.start)) {
    if (block.start >= end) break
    if (block.start > cursor) gaps.push({start: cursor, end: block.start})
    cursor = Math.max(cursor, block.end)
  }
  if (cursor < end) gaps.push({start: cursor, end})
  return gaps
}

export function planDay(tasks, {today, start, end, pause, includeInbox, firstId, reservations=[]}) {
  const busy = pause ? [...reservations,pause] : [...reservations]
  const work = []
  const blocked = []
  const prerequisites=new Set(tasks.flatMap(t=>t.dependsOn||[]))
  const warnings = []
  const previous = new Date(today+'T00:00:00Z')
  previous.setUTCDate(previous.getUTCDate()-1)
  const yesterday = previous.toISOString().slice(0,10)
  for (const task of tasks) {
    if (task.done || task.date > today) continue
    if (task.meeting || task.fixed) {
      if ((task.date === today || task.date === yesterday) && task.time) {
        const at = minutes(task.time) - (task.date === yesterday ? 1440 : 0)
        busy.push({start:at, end:at + (task.duration || 30), title:task.title})
      } else if (!task.date || task.date === today) {
        warnings.push('Set a date and time for “' + task.title + '” before planning.')
      }
      continue
    }
    if (task.date || includeInbox || dueBy(task,today)) {
      const waiting=blockers(task,tasks)
      if(waiting.length){
        blocked.push({task,waiting})
        if((task.date===today||task.date===yesterday) && task.time){
          const at=minutes(task.time)-(task.date===yesterday?1440:0)
          busy.push({start:at,end:at+(task.duration||30),title:task.title})
        }
      } else work.push(task)
    }
  }
  const slots = freeSlots(start,end,busy)
  const capacity = slots.reduce((sum,s) => sum + s.end - s.start,0)
  const timeline = busy.filter(b=>b.end>start && b.start<end).map(b=>({
    ...b,start:Math.max(start,b.start),end:Math.min(end,b.end)
  }))
  const changes = new Map()
  const remaining = []
  // A manual choice wins the first fitting slot. Surface any deadline it displaces.
  const urgentDeadline=t=>dueBy(t,today)?deadlineTime(t):'z'
  work.sort((a,b) => Number(b.id===firstId)-Number(a.id===firstId) ||
    urgentDeadline(a).localeCompare(urgentDeadline(b)) ||
    (a.priority || 'P2').localeCompare(b.priority || 'P2') ||
    (deadlineTime(a) || 'z').localeCompare(deadlineTime(b) || 'z') ||
    (a.date || 'z').localeCompare(b.date || 'z'))
  for (const task of work) {
    const duration = task.duration || 30
    const due = task.deadline?.slice(0,10)
    const limit = !due || due > today ? end : due < today ? 0 : minutes(deadlineTime(task).slice(11))
    const room = slot => Math.min(limit,slot.end) - slot.start
    let slot = slots.find(s => room(s) >= duration)
    if (!slot && task.split && !task.subtasks?.length && !prerequisites.has(task.id) && (!due || due > today)) {
      // Only split into a meaningful block and a meaningful remainder.
      slot = slots.filter(s=>room(s)>=15 && duration>=30).sort((a,b)=>room(b)-room(a))[0]
    }
    const used = !slot ? 0 : room(slot)>=duration ? duration : Math.min(room(slot),duration-15)
    if (used) {
      const at = slot.start
      slot.start += used
      timeline.push({start:at,end:at+used,title:task.title,task})
      changes.set(task.id,{date:today,time:clock(at),duration:used})
    }
    if (used < duration) {
      const urgent = dueBy(task,today)
      remaining.push({task, duration:duration-used, partial:used>0, urgent})
    }
  }
  timeline.sort((a,b)=>a.start-b.start)
  return {timeline, capacity, changes, remaining, warnings, blocked, work,
    workload:work.reduce((sum,t)=>sum+(t.duration||30),0)}
}

export function applyPlan(tasks, plan, tomorrow) {
  const rest = new Map(plan.remaining.map(r=>[r.task.id,r]))
  return tasks.flatMap(t=>{
    const item = rest.get(t.id)
    const scheduled = plan.changes.get(t.id)
    if (!item) return scheduled ? [{...t,...scheduled}] : [t]
    // Never silently push an urgent task past its deadline.
    const unscheduled = {...t, time:'', date:item.urgent?t.date:tomorrow, duration:item.duration}
    if (!item.partial) return [unscheduled]
    const {seriesId,originalDate,...continuation}=unscheduled
    return [{...t,...scheduled},{...continuation,id:crypto.randomUUID(),title:t.title+' (continued)'}]
  })
}
