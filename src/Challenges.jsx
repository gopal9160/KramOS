import React,{useState} from 'react'
import {Code,Headphones,Briefcase,Check,PenLine,Share2,Plus} from 'lucide-react'
import {Button,Card} from './ui'
import {plusDays} from './repeat.mjs'
import {challengeStats,targetStats,roundAmount,targetKey,trackingModes} from './challenges.mjs'
import './challenges.css'

const templates=[
  ['Code daily',100,Code,'Write or improve a piece of code each day.'],
  ['Deep work',30,Headphones,'Finish one distraction-free focus session.'],
  ['Interview prep',90,Briefcase,'Practice one interview question each day.']
]
const label=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})

export function TrackingFields({item}){
  const [mode,choose]=useState(item.tracking||'tasks')
  const focus=mode!=='tasks'&&mode!=='manual'
  return <>
    <label>Track automatically<select name="tracking" value={mode} onChange={e=>choose(e.target.value)}>
      {Object.entries(trackingModes).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    {focus&&<label className="ct-restrict"><input type="checkbox" name="linkedOnly" defaultChecked={item.linkedOnly}/>Only focus on linked tasks</label>}
    <p className="ct-help">{focus?'New timers count when they finish. Link individual tasks in the task editor.':
      mode==='tasks'?'Choose this target under Challenge targets when adding or editing a task.':'Only amounts you enter will count.'}
      {item.id!=null&&mode!==(item.tracking||'tasks')?' Switching modes recalculates linked progress. Manual entries stay unchanged.':''}</p>
  </>
}

function DailyAmount({title,amount,save}){
  const [draft,setDraft]=useState(null)
  return <input type="number" min="0" step="0.01" max="9999999" inputMode="decimal"
    aria-label={'Daily total for '+title} value={draft??amount}
    onFocus={e=>e.target.select()}
    onChange={e=>{
      const input=e.target
      setDraft(input.value)
      if(input.value!==''&&input.validity.valid)save(input.valueAsNumber)
    }}
    onKeyDown={e=>{if(e.key==='Enter'&&e.target.reportValidity())e.target.blur()}}
    onBlur={()=>setDraft(null)}/>
}

function Targets({row,today,end,edit,log,automatic}){
  const [picked,pick]=useState('')
  const last=end<today?end:today
  const date=picked>=row.start&&picked<=last?picked:last
  const started=today>=row.start
  return <div className="ct-section">
    <div className="ct-head">
      <h3>Targets</h3>
      <Button onClick={()=>edit('Target',{challengeId:row.id})}><Plus/>Add target</Button>
    </div>
    {!row.targets?.length?<small>Track a total, like 300 problems solved or 50 hours studied.</small>:<>
      {started&&<div className="ct-date"><label>Log for <input type="date" value={date} min={row.start} max={last}
        onChange={e=>pick(e.target.value)}/></label>
        {date!==today&&last===today&&<Button onClick={()=>pick('')}>Today</Button>}
        <small>Enter only extra progress here. Linked work counts automatically.</small></div>}
      {row.targets.map(t=>{
        const auto=automatic.get(targetKey(row,t))
        const {total,percent}=targetStats(t,date,auto)
        const amount=t.log[date]||0
        const save=n=>log(row,t.id,date,n)
        return <div key={t.id} className="ct-row">
          <div className="ct-info">
            <Button onClick={()=>edit('Target',{...t,challengeId:row.id})} aria-label={'Edit target '+t.title}>{t.title}<PenLine/></Button>
            <small>{total} / {t.goal} · {percent===100?'Reached':percent+'%'}</small>
            <progress max={t.goal} value={Math.min(total,t.goal)} aria-label={t.title}/>
            <small>{trackingModes[t.tracking||'tasks']}{started&&t.tracking!=='manual'?' · +'+roundAmount(auto?.[date]||0)+' automatic':''}</small>
          </div>
          {started&&<div className="ct-actions">
            <DailyAmount key={date} title={t.title} amount={amount} save={save}/>
            <Button className="outline" aria-label={'Add one '+t.title} disabled={amount>9999998}
              onClick={()=>save(roundAmount(amount+1))}>+1</Button>
          </div>}
        </div>
      })}
    </>}
  </div>
}

function Tracker({row,today,toggle,edit,log,automatic}){
  const {state,end,count,day,current,best,checked}=challengeStats(row,today)
  const active=state==='Active'
  const dates=Array.from({length:row.days},(_,i)=>plusDays(row.start,i))
  return <Card className="challenge-track">
    <div className="challenge-top">
      <div><small>{active?'Day '+day+' of '+row.days:state} · {label(row.start)} – {label(end)}</small>
        <h2>{row.title}</h2></div>
      <Button aria-label={'Edit '+row.title} onClick={()=>edit('Challenge',row)}><PenLine/></Button>
    </div>
    <div className="challenge-stats">
      <span><b>{count} / {row.days}</b>Days checked</span>
      <span><b>{current}</b>Current streak</span>
      <span><b>{best}</b>Best streak</span>
    </div>
    <Targets {...{row,today,end,edit,log,automatic}}/>
    <div className="challenge-grid" role="group" aria-label="Check-in history">
      {dates.map((date,i)=>{
        const done=row.checks.includes(date)
        const name='Day '+(i+1)+' · '+label(date)
        return <button key={date} aria-label={name} title={name} aria-pressed={done}
          aria-current={date===today?'date':undefined} disabled={date>today}
          onClick={()=>toggle(row,date)}>{done?<Check/>:i+1}</button>
      })}
    </div>
    <div className="challenge-controls">
      {(active||checked)&&<Button className={checked?'outline':'mint'} aria-pressed={checked}
        onClick={()=>toggle(row,today)}><Check/>{checked?'Undo today':'Check in today'}</Button>}
      {day>0&&<Button onClick={()=>edit('Report',{challenge:row})}><Share2/>Daily report</Button>}
      {day<=0&&<small>First check-in opens {label(row.start)}</small>}
    </div>
  </Card>
}

export default function Challenges({challenges,today,edit,toggle,log,automatic}){
  const open=[],past=[]
  for(const row of challenges){
    const {state}=challengeStats(row,today)
    if(state==='Ended'||state==='Completed')past.push(row)
    else open.push(row)
  }
  const tracker=row=><Tracker key={row.id} {...{row,today,toggle,edit,log,automatic}}/>
  return <div className="challenge-page">
    {open.map(tracker)}
    {!!past.length&&<><h3>Finished</h3>{past.map(tracker)}</>}
    {!!challenges.length&&<p>Tap a day to add or undo a check-in. Future dates unlock each morning.</p>}
    <section className="challenge-start">
      <h2>{challenges.length?'Start another challenge':'What will you do every day?'}</h2>
      {!challenges.length&&<p>Choose a starting point or <button onClick={()=>edit('Challenge')}>create your own</button>. Check in once a day to build a streak.</p>}
      {templates.map(([title,days,Icon,description])=><Button key={title}
        onClick={()=>edit('Challenge',{title,days})}>
        <Icon/><span><strong>{title}</strong><small>{description}</small></span>
        <em>{days} days</em><Plus/>
      </Button>)}
    </section>
  </div>
}
