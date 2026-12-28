import React,{useEffect,useState} from 'react'
import {Sun,Target,Layers,CalendarDays,Repeat2,BookOpen,ChartNoAxesColumn,Headphones,
  ListChecks,LayoutGrid,Plus,Check,ArrowUpRight,Play,Pause,RotateCcw,ChevronRight,Clock3,Feather,Zap} from 'lucide-react'
import {iso,shift,Priority} from './Calendar'
import {useSaved,read} from './data'
import {nextAction} from './today.mjs'
import {minutes} from './rescue.mjs'
import {useGoogleCalendar} from './GoogleCalendar'
import {blockers} from './mission.mjs'
import {Meter} from './Panel'
import './today.css'

export const pages={
  today:['Today',Sun],tasks:['Tasks',ListChecks],calendar:['Calendar',CalendarDays],focus:['Focus',Headphones],
  goals:['Goals',Target],projects:['Projects',Layers],habits:['Habits',Repeat2],journals:['Journal',BookOpen],
  insights:['Insights',ChartNoAxesColumn],workspace:['Workspace',LayoutGrid]
}
import {Card,Button,Chip} from './ui'
export function useFocus(){
  const [session,set]=useSaved('focusSession',null)
  const [log,save]=useSaved('focusLog',[])
  const [time,tick]=useState(Date.now)
  const remaining=session?.end?Math.max(0,Math.ceil((session.end-time)/1000)):session?.seconds??0
  useEffect(()=>{
    if(!session?.end) return
    const timer=setInterval(()=>tick(Date.now()),500)
    return ()=>clearInterval(timer)
  },[session])
  useEffect(()=>{
    if(!session?.end||remaining>0) return
    if(!log.some(l=>l.id===session.id)) save([...log,{id:session.id,date:iso(new Date(session.end)),minutes:session.minutes}])
    set(null)
  },[remaining,session])
  function start(task,minutes=25){
    if(!session){
      const now=Date.now()
      tick(now)
      set({id:crypto.randomUUID(),taskId:task?.id,title:task?.title||'Open focus',minutes,end:now+minutes*60000})
    }
    location.hash='focus'
  }
  function pause(){
    tick(Date.now())
    set(session.end?{...session,end:null,seconds:remaining}:{...session,end:Date.now()+remaining*1000})
  }
  return {session,start,pause,reset:()=>set(null),log,remaining}
}

function Round({done,onClick,title}){
  return <Button className="round" aria-label={(done?'Undo ':'Complete ')+title} aria-pressed={done} onClick={onClick}>{done&&<Check/>}</Button>
}

export function Today({now,tasks,daily,check,toggle,edit,focus,startJournal,rescue,undo,capture,prioritize}){
  const today=iso(now)
  const minute=now.getHours()*60+now.getMinutes()
  const google=useGoogleCalendar(today,today)
  const agenda=google.rows.filter(t=>!t.time||minutes(t.time)+t.duration>minute)
    .sort((a,b)=>a.time.localeCompare(b.time))
  const yesterday=iso(shift(now,-1))
  const {task,reason,upcoming}=nextAction(tasks,today,minute)
  function rowStatus(t){
    if(t.done)return 'Done'
    if(blockers(t,tasks).length)return 'Blocked'
    if(!t.date)return 'Inbox'
    if(t.date===yesterday&&t.time&&minutes(t.time)+(t.duration||30)>1440+minute)return 'In progress'
    if(t.date<today)return 'Overdue'
    return t.time||(t.duration||30)+' min'
  }
  const rows=tasks.filter(t=>t.date===today||(t.done?t.completedOn===today:!t.date||t.date<today))
    .sort((a,b)=>Number(a.done)-Number(b.done)||(a.time||'z').localeCompare(b.time||'z'))
  const [draft,type]=useState('')
  const add=()=>edit('Task',{date:today})
  const [showAll,expand]=useState(false)
  const completed=rows.filter(t=>t.done).length
  return <div className="day-home">
    <div className="day-head">
      <div><h1>Today</h1><span>{now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</span></div>
      <Button className="secondary" onClick={add}><Plus/>Add task</Button>
    </div>
    <Card className="spotlight">
      {(focus.session||task)&&<div className="eyebrow">{focus.session?'Focus session':upcoming?'Up next':'Do now'}</div>}
      <h2>{focus.session?.title||task?.title||(rows.some(r=>!r.done)?'Finish the blocking tasks first':rows.length?'You’re all caught up':'What matters today?')}</h2>
      {focus.session?<a className="mint" href="#focus">Return to focus <ArrowUpRight/></a>:task?<>
        <p><Clock3/>{task.duration||30} min <i/> {reason}</p>
        <div className="spot-actions">
          {upcoming?<Button className="mint" onClick={()=>edit('Task',task)}>View task</Button>:<>
            <Button className="mint" onClick={()=>focus.start(task,Math.min(25,task.duration||30))}><Play/>Start focus</Button>
            <Button onClick={()=>toggle(task)}><Check/>Done</Button></>}
        </div>
      </>:rows.some(r=>!r.done)?<a className="mint" href="#tasks">Review tasks <ArrowUpRight/></a>:
        <form onSubmit={e=>{
          e.preventDefault()
          if(!draft.trim()) return
          capture(draft.trim())
          type('')
        }}><input aria-label="First priority" placeholder="Your first task" required value={draft} onChange={e=>type(e.target.value)}/><Button className="mint">Add</Button></form>}
    </Card>
    <div className="day-grid">
      <Card className="day-list">
        <div className="list-title"><h3>My day</h3><a href="#calendar"><CalendarDays/>Calendar</a></div>
        <div className="day-line plan-row"><Button onClick={rescue}><Zap/>Rescue My Day</Button>{undo&&<Button onClick={undo}>Undo plan</Button>}
          {!!rows.length&&<small>{completed} of {rows.length} done</small>}
        </div>
        {agenda.slice(0,3).map(t=><a className="day-line google-today" key={t.id} href="#calendar" title={t.title+' · Google Calendar'}>
          <CalendarDays color={t.googleColor}/><span>{t.title}</span><small>{t.time||'All day'}</small>
        </a>)}
        {agenda.length>3&&<a className="day-link" href="#calendar">{agenda.length-3} more on Google Calendar <ArrowUpRight/></a>}
        {!rows.length&&!agenda.length&&<p className="empty-list">Tasks due today and unfinished work appear here.</p>}
        {rows.slice(0,showAll?rows.length:6).map(t=><div key={t.id} className="day-line">
          <Round title={t.title} done={t.done} onClick={()=>toggle(t)}/>
          <Button onClick={()=>edit('Task',t)} className={t.done?'finished':''}>{t.title}</Button>
          <small>{rowStatus(t)}</small>
          <Priority task={t} change={prioritize}/>
        </div>)}
        {rows.length>6&&<Button className="day-link" onClick={()=>expand(!showAll)}>{showAll?'Show less':'Show '+(rows.length-6)+' more'}</Button>}
        <a className="day-link" href="#tasks">All tasks <ArrowUpRight/></a>
      </Card>
      <Card className="day-list">
        <div className="list-title"><h3>Habits</h3><a href="#habits">{daily.length?daily.filter(h=>h.done).length+' of '+daily.length+' done':'Manage'}<ChevronRight/></a></div>
        {!daily.length&&<p className="empty-list">Pick a routine you want to repeat every day.</p>}
        {daily.map(h=><div key={h.id} className="day-line">
          <Round done={h.done} title={h.name} onClick={()=>check(h.id)}/>
          <Button onClick={()=>edit('Habit',h)} className={h.done?'finished':''}>{h.name}</Button>
        </div>)}
        <Button className="day-link" onClick={()=>edit('Habit')}><Plus/>Add habit</Button>
        <Button className="journal-link" onClick={startJournal}><Feather/>Today’s journal <ArrowUpRight/></Button>
      </Card>
    </div>
  </div>
}

export function Focus({focus,tasks,now}){
  const [length,choose]=useState(25)
  const {task}=nextAction(tasks,iso(now),now.getHours()*60+now.getMinutes())
  const {session,remaining}=focus
  const seconds=session?remaining:length*60
  const pad=n=>String(n).padStart(2,'0')
  return <Card className="focus-room">
    <h3>{session?.title||task?.title||'Open focus'}</h3>
    <strong>{pad(Math.floor(seconds/60))}:{pad(seconds%60)}</strong>
    <div>{session?<><Button className="mint" onClick={focus.pause}>{session.end?<><Pause/>Pause</>:<><Play/>Resume</>}</Button>
      <Button onClick={focus.reset}><RotateCcw/>End session</Button></>:<>
      {[15,25,45].map(n=><Chip key={n} aria-pressed={length===n} onClick={()=>choose(n)}>{n} min</Chip>)}
      <Button className="mint" onClick={()=>focus.start(task,length)}><Play/>Start focus</Button></>}</div>
    <p>{focus.log.filter(l=>l.date===iso(now)).reduce((n,l)=>n+l.minutes,0)} focused minutes today</p>
  </Card>
}

export function Insights({tasks,now,focus}){
  const week=Array.from({length:91},(_,i)=>shift(now,i-90))
  const history=week.map(date=>({
    date:iso(date),
    day:date.toLocaleDateString('en-US',{weekday:'short'}),
    habits:read('habits.'+date.toDateString()).length,
    tasks:tasks.filter(t=>t.done&&t.completedOn===iso(date)).length,
    focus:focus.log.filter(l=>l.date===iso(date)).reduce((n,l)=>n+l.minutes,0)
  }))
  const days=history.slice(-7)
  const [selected,pick]=useState(null)
  const detail=history.find(d=>d.date===selected)||days.at(-1)
  return <Card className="report"><h3>Last seven days</h3>
    <div className="week-chart">{days.map(d=><div key={d.day}>
      <strong>{d.tasks+d.habits}</strong>
      <div style={{height:140*(d.tasks+d.habits)/Math.max(1,...days.map(x=>x.tasks+x.habits))}}/>
      {d.day}
    </div>)}</div>
    <p>Completed tasks and habit check-ins</p>
    {['tasks','habits','focus'].map((k,i)=><div className="day-line" key={k}>{['Tasks completed','Habit check-ins','Minutes in finished focus sessions'][i]}<b>{days.reduce((sum,d)=>sum+d[k],0)}</b></div>)}
    <h3>Activity over 13 weeks</h3>
    <div className="activity">{history.map(d=><button key={d.date} aria-label={d.date+' · '+d.tasks+' tasks, '+d.habits+' habits, '+d.focus+' minutes'}
      aria-pressed={detail.date===d.date} data-level={Math.min(4,d.tasks+d.habits+Number(d.focus>0))}
      onClick={()=>pick(d.date)}/>)}</div>
    <p aria-live="polite">{detail.date} · {detail.tasks} tasks · {detail.habits} habits · {detail.focus} min focused</p>
  </Card>
}

export function Goals({projects,goals,tasks,edit,toggle}){
  return <Card className="report">
    <Button className="mint" onClick={()=>edit('Goal')}><Plus/>Add goal</Button>
    {goals.map(g=><div key={g.id} className="day-line"><Round title={g.title} done={g.done} onClick={()=>toggle(g)}/>
      <Button className={g.done?'finished':''} onClick={()=>edit('Goal',g)}>{g.title}</Button></div>)}
    <h3>Project goals</h3>
    {projects.filter(p=>p.goal).map(p=><div className="day-line" key={p.id}>
      <Button onClick={()=>edit('Project',p)}>{p.goal}</Button><Meter rows={tasks.filter(t=>t.project===p.id)} color="#72c6ad"/>
    </div>)}
    <a className="day-link" href="#projects">Manage projects <ChevronRight/></a>
  </Card>
}
