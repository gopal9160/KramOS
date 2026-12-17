import {Button,Modal} from './ui'
import React, {useState} from 'react'
import {Zap, X, Lock, ArrowRight} from 'lucide-react'
import {iso, shift, Priority} from './Calendar'
import {applyPlan, clock, minutes, planDay} from './rescue.mjs'
import './rescue.css'

function duration(n){
  return [n>=60 && Math.floor(n/60)+'h', (n%60 || !n) && n%60+'m'].filter(Boolean).join(' ')
}

export default function Rescue({now,tasks,close,apply}){
  const today=iso(now)
  const current=now.getHours()*60+now.getMinutes()
  const [start,setStart]=useState(clock(Math.min(1439,Math.ceil((current+1)/5)*5)))
  const [end,setEnd]=useState(current>=1320?'23:59':'22:00')
  const [pause,setPause]=useState(false)
  const [from,setFrom]=useState('19:00')
  const [until,setUntil]=useState('19:30')
  const [inbox,include]=useState(false)
  const [error,report]=useState('')
  const invalid=!start||!end||start>=end||minutes(start)<current
    ? 'Choose a start from now onward and a later finish today.'
    : pause&&(!from||!until||from>=until||from<start||until>end)
      ? 'Keep the entire break inside your planning window.' : ''
  const plan=planDay(tasks,{today,start:minutes(start),end:minutes(end),includeInbox:inbox,
    pause:pause?{start:minutes(from),end:minutes(until),title:'Break'}:null})
  const used=plan.workload-plan.remaining.reduce((sum,r)=>sum+r.duration,0)
  const delayed=plan.remaining.filter(r=>!r.urgent)
  const conflicts=plan.remaining.filter(r=>r.urgent)
  function commit(){
    const actual=new Date()
    if(iso(actual)!==today || actual.getHours()*60+actual.getMinutes()>minutes(start)){
      report('This preview has expired. Close it and open a fresh plan.')
      return
    }
    if(localStorage.getItem('kram.tasks')!==JSON.stringify(tasks)){
      report('Tasks changed in another window. Refresh before planning again.')
      return
    }
    apply(applyPlan(tasks,plan,iso(shift(now,1))))
  }
  return <Modal close={close} className="rescue" aria-labelledby="rescue-title">
    <Button className="close" aria-label="Close preview" onClick={close}><X/></Button>
    <h3 id="rescue-title"><Zap/>Rescue My Day</h3>
    <p>Replan unfinished work from today and earlier. Meetings and fixed tasks stay put.</p>
    <div className="pair">
      <label>Start<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>Finish<input type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label>
    </div>
    <label><input type="checkbox" checked={pause} onChange={e=>{
      setPause(e.target.checked)
      if(start && end){
        const mid=Math.floor((minutes(start)+minutes(end))/2)
        setFrom(clock(mid))
        setUntil(clock(Math.min(mid+30,minutes(end))))
      }
    }}/> Protect a break</label>
    {pause&&<div className="pair">
      <label>Break start<input type="time" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Break end<input type="time" value={until} onChange={e=>setUntil(e.target.value)}/></label>
    </div>}
    <label><input type="checkbox" checked={inbox} onChange={e=>include(e.target.checked)}/> Include undated tasks</label>
    {invalid||error||plan.warnings.length ?
      <p className="warn" role="alert">{invalid||error||plan.warnings.join(' ')}</p>:
      <>
        <div className="budget">
          <div>Available<b>{duration(plan.capacity)}</b></div>
          <div>Workload<b>{duration(plan.workload)}</b></div>
          <div>Scheduled<b>{duration(used)}</b></div>
        </div>
        <h4>Today's preview</h4>
        {!plan.workload&&!plan.blocked.length&&<p>No flexible tasks. Add a task or include undated work.</p>}
        {plan.blocked.length>0&&<>
          <h4>Waiting on other tasks · Left unchanged</h4>
          {plan.blocked.map(({task,waiting})=><div key={task.id} className="block">
            <Lock/><div>{task.title}<small>Finish {waiting.map(t=>t.title).join(', ')} first</small></div>
          </div>)}
        </>}
        {plan.timeline.map((b,i)=><div className="block" key={i}>
          <time>{clock(b.start)} – {clock(b.end)}</time>
          <div>{b.title}{b.task?.time&&<small>Previously {b.task.date} at {b.task.time}</small>}</div>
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
          <Button className="new" disabled={!plan.workload} onClick={commit}>Apply plan</Button>
        </div>
      </>}
  </Modal>
}
