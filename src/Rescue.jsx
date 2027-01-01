import {Button,Chip,Modal} from './ui'
import React, {useState} from 'react'
import {Zap, X, Lock, ArrowRight} from 'lucide-react'
import {iso, shift, Priority} from './Calendar'
import {mergePlan,planningTasks,clock,minutes,planDay} from './rescue.mjs'
import './rescue.css'
import {currentTasks} from './data'
import {useGoogleCalendar} from './GoogleCalendar'
import {reservations} from './googleEvents.mjs'

function duration(n){
  return [n>=60 && Math.floor(n/60)+'h', (n%60 || !n) && n%60+'m'].filter(Boolean).join(' ')
}

export default function Rescue({now,records,close,apply}){
  const today=iso(now)
  const google=useGoogleCalendar(today,today)
  const [skipCalendar,skip]=useState(false)
  const waiting=!skipCalendar&&(google.status==='loading'||(google.error&&google.status!=='unconfigured'))
  const tasks=planningTasks(records,today)
  const current=now.getHours()*60+now.getMinutes()
  const soon=Math.min(1438,Math.ceil(current/5)*5)
  const finish=soon>=1320?'23:59':'22:00'
  const [start,setStart]=useState(clock(soon))
  const [end,setEnd]=useState(finish)
  const [first,choose]=useState('')
  const [pause,setPause]=useState(false)
  const [from,setFrom]=useState('19:00')
  const [until,setUntil]=useState('19:30')
  const [inbox,include]=useState(false)
  const [error,report]=useState('')
  function protect(a,b){
    const mid=Math.floor((a+b)/2)
    setFrom(clock(mid))
    setUntil(clock(Math.min(mid+30,b)))
  }
  function windowFromNow(stop){
    setStart(clock(soon))
    setEnd(stop)
    report('')
    if(pause)protect(soon,minutes(stop))
  }
  const invalid=current>=1439?'Today is over. Your tasks are unchanged.':
    !start||!end||start>=end||minutes(start)<current
    ? 'Choose a start from now onward and a later finish today.'
    : pause&&(!from||!until||from>=until||from<start||until>end)
      ? 'Keep the entire break inside your planning window.' : ''
  const firstId=tasks.find(t=>String(t.id)===first)?.id
  const plan=planDay(tasks,{today,firstId,start:minutes(start),end:minutes(end),includeInbox:inbox,
    reservations:skipCalendar?[]:reservations(google.rows),
    pause:pause?{start:minutes(from),end:minutes(until),title:'Break'}:null})
  const used=plan.workload-plan.remaining.reduce((sum,r)=>sum+r.duration,0)
  const delayed=plan.remaining.filter(r=>!r.urgent)
  const conflicts=plan.remaining.filter(r=>r.urgent)
  const chosen=plan.changes.get(firstId)
  const fillsGap=chosen&&plan.timeline.some(b=>b.task&&b.start<minutes(chosen.time))
  function commit(){
    const actual=new Date()
    if(iso(actual)!==today || actual.getHours()*60+actual.getMinutes()>minutes(start)){
      report('The start time has passed. Pick a fresh planning window.')
      return
    }
    if(!currentTasks(records)){
      report('Tasks changed in another window. Refresh before planning again.')
      return
    }
    apply(mergePlan(records,tasks,plan,iso(shift(now,1))))
  }
  return <Modal close={close} className="rescue" aria-labelledby="rescue-title">
    <Button className="close" aria-label="Close preview" onClick={close}><X/></Button>
    <h3 id="rescue-title"><Zap/>Rescue My Day</h3>
    <p>Fit unfinished work around meetings and fixed tasks. Preview changes before applying.</p>
    <div className="rescue-presets">
      {[[60,'Next hour'],[120,'Next 2 hours'],[0,'Rest of day']].map(([n,name])=>{
        const stop=n?clock(soon+n):finish
        if(soon+n>1439)return null
        return <Chip key={name} aria-pressed={start===clock(soon)&&end===stop} onClick={()=>windowFromNow(stop)}>{name}</Chip>
      })}
    </div>
    <div className="pair" onChange={()=>report('')}>
      <label>Start<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>Finish<input type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
    </div>
    <label><input type="checkbox" checked={pause} onChange={e=>{
      setPause(e.target.checked)
      if(start && end)protect(minutes(start),minutes(end))
    }}/> Protect a break</label>
    {pause&&<div className="pair">
      <label>Break start<input type="time" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Break end<input type="time" value={until} onChange={e=>setUntil(e.target.value)}/></label>
    </div>}
    <label><input type="checkbox" checked={inbox} onChange={e=>{include(e.target.checked);if(!e.target.checked&&!tasks.find(t=>t.id===firstId)?.date)choose('')}}/> Include undated tasks</label>
    {plan.work.length>1&&<label className="rescue-first">Prioritize
      <select value={first} onChange={e=>choose(e.target.value)}>
        <option value="">Automatic · Deadlines, then priority</option>
        {plan.work.map(t=><option key={t.id} value={t.id}>{t.title} · {duration(t.duration||30)}</option>)}
      </select>
    </label>}
    {waiting?<p role="status">{google.loading?'Checking Google Calendar…':<>
      {google.error} <Button onClick={google.refresh}>Retry</Button>
      <Button onClick={()=>skip(true)}>Plan without Google Calendar</Button>
    </>}</p>:invalid||error||plan.warnings.length ?
      <p className="warn" role="alert">{invalid||error||plan.warnings.join(' ')}</p>:
      <>
        <div className="budget" aria-live="polite">
          <div>Available<b>{duration(plan.capacity)}</b></div>
          <div>Workload<b>{duration(plan.workload)}</b></div>
          <div>Scheduled<b>{duration(used)}</b></div>
        </div>
        <div className="rescue-map" aria-hidden="true">
          {plan.timeline.map((b,i)=><i key={i} className={b.task?'work':'reserved'} style={{
            left:(b.start-minutes(start))/(minutes(end)-minutes(start))*100+'%',
            width:(b.end-b.start)/(minutes(end)-minutes(start))*100+'%'
          }}/>)}
        </div>
        <h4>Today · {plan.changes.size} planned</h4>
        {fillsGap&&<p>Your pick fits at {chosen.time}. Shorter tasks fill the gap before it.</p>}
        {first&&plan.work.some(t=>t.id===firstId)&&!plan.changes.has(firstId)&&
          <p className="warn">Your first choice doesn’t fit. Try a longer window or a shorter task.</p>}
        {!plan.workload&&!plan.blocked.length&&<p>No flexible tasks. Add a task or include undated work.</p>}
        {plan.blocked.length>0&&<>
          <h4>Waiting on other tasks · Left unchanged</h4>
          {plan.blocked.map(({task,waiting})=><div key={task.id} className="block">
            <Lock/><div>{task.title}<small>Finish {waiting.map(t=>t.title).join(', ')} first</small></div>
          </div>)}
        </>}
        {plan.timeline.map((b,i)=><div className="block" key={i}>
          <time>{clock(b.start)} – {clock(b.end)}</time>
          <div>{b.title}{b.task?.time&&(b.task.date!==today||b.task.time!==clock(b.start))&&<small>Previously {b.task.date===today?'':b.task.date+' at '}{b.task.time}</small>}</div>
          {b.task?<Priority task={b.task}/>:<Lock/>}
        </div>)}
        {conflicts.length>0&&<>
          <h4 className="warn">Deadline at risk</h4>
          <p>No slot fits before the deadline. Applying clears the planned time and keeps the date.</p>
          {conflicts.map(({task})=><div key={task.id} className="block">{task.title} · due {task.deadline.replace('T',' ')}</div>)}
        </>}
        {delayed.length>0&&<>
          <h4>Tomorrow · No time assigned</h4>
          {delayed.map(r=><div key={r.task.id} className="block"><ArrowRight/>{r.task.title}{r.partial?' (continued)':''} · {duration(r.duration)}</div>)}
        </>}
        <div className="actions"><Button onClick={close}>Cancel</Button>
          <Button className="mint" disabled={!plan.workload} onClick={commit}>Apply plan</Button>
        </div>
      </>}
  </Modal>
}
