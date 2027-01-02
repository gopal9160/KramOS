import React,{useEffect,useState} from 'react'
import {Settings,Sun,Target,Layers,CalendarDays,Repeat2,BookOpen,ChartNoAxesColumn,Headphones,Share2,Flag,
  ListChecks,LayoutGrid,Plus,Check,ArrowUpRight,Play,Pause,RotateCcw,ChevronRight,Clock3,Feather,Zap,Flame} from 'lucide-react'
import {useReducedMotion} from 'framer-motion'
import {iso,shift,Priority} from './Calendar'
import {useSaved,read} from './data'
import {nextAction} from './today.mjs'
import {minutes} from './rescue.mjs'
import {eventColor,labelTime,segments} from './schedule.mjs'
import {useGoogleCalendar} from './GoogleCalendar'
import {blockers} from './mission.mjs'
import {Meter} from './Panel'
import {termName,progressOf} from './goalProgress.mjs'
import {focusLinks} from './challenges.mjs'
import TodayBanner from './TodayBanner.jsx'
import {useAccount} from './accountState'
import './today.css'

export const pages={
  today:['Today',Sun],tasks:['Tasks',ListChecks],calendar:['Calendar',CalendarDays],focus:['Focus',Headphones],
  goals:['Goals',Target],challenges:['Challenges',Flag],projects:['Projects',Layers],habits:['Habits',Repeat2],journals:['Journal',BookOpen],
  insights:['Insights',ChartNoAxesColumn],workspace:['Workspace',LayoutGrid],settings:['Settings',Settings]
}
import {Card,Button,Chip,RingMeter,AnimatePresence,motion,smoothEase,gentleSpring} from './ui'

export function useFocus(options){
  const [session,set]=useSaved('focusSession',null)
  const [log,save]=useSaved('focusLog',[])
  const [,tick]=useState(0)
  const secondsLeft=()=>session?.end?Math.max(0,Math.ceil((session.end-Date.now())/1000)):session?.seconds??0
  const remaining=secondsLeft()
  useEffect(()=>{
    if(!session?.end) return
    const refresh=()=>tick(n=>n+1)
    const timer=setInterval(refresh,500)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[session])
  useEffect(()=>{
    if(!session?.end||remaining>0) return
    if(!log.some(l=>l.id===session.id)) save([...log,{id:session.id,date:iso(new Date(session.end)),minutes:session.minutes,
      ...(session.targetLinks?.length?{targetLinks:session.targetLinks}:{})}])
    set(null)
  },[remaining,session])
  function start(task,minutes=25,targetLinks=focusLinks(options,task)){
    if(!session){
      const now=Date.now()
      set({id:crypto.randomUUID(),taskId:task?.id,title:task?.title||'Open focus',minutes,end:now+minutes*60000,
        ...(targetLinks.length?{targetLinks}:{})})
    }
    location.hash='focus'
  }
  function pause(){
    const seconds=secondsLeft()
    if(!seconds){tick(n=>n+1);return}
    set(session.end?{...session,end:null,seconds}:{...session,end:Date.now()+seconds*1000})
  }
  return {session,start,pause,reset:()=>set(null),log,remaining,options}
}

function Round({done,onClick,title}){
  const reduce=useReducedMotion()
  return <Button className="round" aria-label={(done?'Undo ':'Complete ')+title} aria-pressed={done} onClick={onClick}>
    {done&&<motion.span className="round-check"
      initial={reduce?false:{scale:0.4,opacity:0}}
      animate={{scale:1,opacity:1}}
      transition={reduce?{duration:0}:gentleSpring}>
      <Check/>
    </motion.span>}
  </Button>
}

function greetingFor(hour){
  if(hour<5) return 'Late night'
  if(hour<12) return 'Good morning'
  if(hour<17) return 'Good afternoon'
  if(hour<22) return 'Good evening'
  return 'Winding down'
}

function SchedulePreview({google,tasks,today,yesterday,minute}){
  const timed=segments([...tasks.filter(t=>!t.done),...google.rows],today,yesterday)
    .filter(s=>s.end>minute)
  const allDay=google.rows.filter(t=>!t.time).map(task=>({task}))
  const agenda=[...timed,...allDay]
  const fallback=google.status==='loading'?'Checking Google Calendar…':
    google.status==='reconnect'?'Reconnect Google Calendar to see your events.':
    google.error||'Nothing scheduled for the rest of today.'
  return <Card className="bento-panel day-list schedule-preview" delay={0.14}>
    <div className="list-title"><h3>Schedule</h3><a href="#calendar"><CalendarDays/>Calendar</a></div>
    {!agenda.length&&<p className="empty-list">{fallback}</p>}
    {agenda.slice(0,3).map(({task,start})=>{
      const active=start!=null&&start<=minute
      return <a key={task.id} className="upcoming-event" href="#calendar"
        title={task.title+(task.google?' · Google Calendar':'')}>
        <time>{start==null?'All day':labelTime(start)}</time>
        <i style={{background:eventColor(task)}}/>
        <span>{task.title}</span>
        {active&&<small>Now</small>}
      </a>
    })}
    {agenda.length>3&&<a className="day-link" href="#calendar">View {agenda.length-3} more <ArrowUpRight/></a>}
  </Card>
}

export function ReportButton({edit}){
  return <Button className="outline report-open" aria-label="Daily report" title="Daily report" onClick={()=>edit('Report')}>
    <Share2/><span>Daily report</span>
  </Button>
}

export function Today({now,tasks,daily,check,toggle,edit,focus,startJournal,rescue,undo,capture,prioritize,focusMinutes=25}){
  const {user}=useAccount()
  const reduce=useReducedMotion()
  const today=iso(now)
  const minute=now.getHours()*60+now.getMinutes()
  const google=useGoogleCalendar(today,today)
  const yesterday=iso(shift(now,-1))
  const {task,appointment,reason,upcoming}=nextAction(tasks,today,minute,google.rows)
  function rowStatus(t){
    if(t.done)return 'Done'
    if(blockers(t,tasks).length)return 'Blocked'
    if(!t.date)return 'Inbox'
    if(t.date===yesterday&&t.time&&minutes(t.time)+(t.duration||30)>1440+minute)return 'In progress'
    if(t.date<today)return 'Overdue'
    return t.time?labelTime(minutes(t.time)):(t.duration||30)+' min'
  }
  const rows=tasks.filter(t=>t.date===today||(t.done?t.completedOn===today:!t.date||t.date<today))
    .sort((a,b)=>Number(a.done)-Number(b.done)||(a.time||'z').localeCompare(b.time||'z'))
  const [draft,type]=useState('')
  const add=()=>edit('Task',{date:today})
  const [showAll,expand]=useState(false)
  const completed=rows.filter(t=>t.done).length
  const habitsDone=daily.filter(h=>h.done).length
  const focusedMin=focus.log.filter(l=>l.date===today).reduce((n,l)=>n+l.minutes,0)
  const nextTimed=segments([...tasks.filter(t=>!t.done),...google.rows],today,yesterday).find(s=>s.start>minute)
  const pct=rows.length?Math.round((completed/rows.length)*100):0

  return <div className="day-home">
    <div className="day-head">
      <div className="day-date">
        <span className="eyebrow"><span className="live-dot" aria-hidden="true"/>{greetingFor(now.getHours())}</span>
        <div>
          <h1>Today</h1>
          <time dateTime={today}>{now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</time>
        </div>
      </div>
      <div className="today-actions">
        <Button className="secondary quick-add" onClick={add}><Plus/>Add task <kbd>Alt N</kbd></Button>
        <ReportButton edit={edit}/>
      </div>
    </div>

    <TodayBanner key={user?.id||'guest'} account={user?.id||'guest'}>
      <span className="spot-tag">{focus.session?(focus.session.end?'Active focus':'Focus paused'):upcoming?'Up next':appointment?'On now':task?'Recommended now':rows.some(r=>!r.done)?'Action needed':rows.length?'Complete':'Get started'}</span>
      <h2>{focus.session?.title||appointment?.title||task?.title||(rows.some(r=>!r.done)?'Finish the blocking tasks first':rows.length?'You’re all caught up':'What matters today?')}</h2>
      {focus.session?<a className="mint" href="#focus">Return to focus <ArrowUpRight/></a>:appointment?<>
        <p><Clock3/>{labelTime(minutes(appointment.time))} – {labelTime(minutes(appointment.time)+appointment.duration)} <i/> Google Calendar</p>
        <a className="mint" href="#calendar">View schedule <ArrowUpRight/></a>
      </>:task?<>
        <p><Clock3/>{task.duration||30} min <i/> {upcoming?'Up next at '+labelTime(minutes(task.time)):reason}</p>
        <div className="spot-actions">
          {upcoming?<Button className="mint" onClick={()=>edit('Task',task)}>View task</Button>:<>
            <Button className="mint" onClick={()=>focus.start(task,Math.min(focusMinutes,task.duration||focusMinutes))}><Play/>Start focus</Button>
            <Button onClick={()=>toggle(task)}><Check/>Done</Button></>}
        </div>
      </>:rows.some(r=>!r.done)?<a className="mint" href="#tasks">Review tasks <ArrowUpRight/></a>:
        <form onSubmit={e=>{
          e.preventDefault()
          if(!draft.trim()) return
          capture(draft.trim())
          type('')
        }}><input aria-label="First priority" placeholder="Your first task" required value={draft} onChange={e=>type(e.target.value)}/><Button className="mint">Add</Button></form>}
    </TodayBanner>

    <div className="pulse-strip" aria-label="Daily overview">
      <Card className="pulse-card" delay={0.06}>
        <RingMeter value={completed} max={Math.max(1,rows.length)} size={42} stroke={3.5} label={pct+'%'}/>
        <div>
          <span className="eyebrow">Tasks</span>
          <strong>{rows.length?completed+' / '+rows.length:'Clear'}</strong>
        </div>
      </Card>
      <Card className="pulse-card" delay={0.09}>
        <RingMeter value={habitsDone} max={Math.max(1,daily.length)} size={42} stroke={3.5} color="var(--sand)" label={daily.length?habitsDone+'/'+daily.length:'0'}/>
        <div>
          <span className="eyebrow">Habits</span>
          <strong>{daily.length?habitsDone+' of '+daily.length:'None yet'}</strong>
        </div>
      </Card>
      <Card className="pulse-card" delay={0.12}>
        <span className={'pulse-icon'+(focus.session?.end?' live':'')} aria-hidden="true"><Headphones/></span>
        <div>
          <span className="eyebrow">Focus</span>
          <strong>{focusedMin} min{focus.session?.end?' · Live':''}</strong>
        </div>
      </Card>
      <Card className="pulse-card" delay={0.15}>
        <span className="pulse-icon sky" aria-hidden="true"><CalendarDays/></span>
        <div>
          <span className="eyebrow">Next up</span>
          <strong className="pulse-truncate">{nextTimed?labelTime(nextTimed.start):google.loading?'Checking…':google.error?'Unavailable':'Nothing else'}</strong>
        </div>
      </Card>
    </div>

    <div className="day-grid">
      <Card className="bento-panel day-list" delay={0.11}>
        <div className="list-title plan-row">
          <h3>My day</h3>
          {!!rows.length&&<small>{completed} of {rows.length} done</small>}
          <Button className="rescue-trigger" onClick={rescue}><Zap/>Rescue My Day</Button>
          {undo&&<Button onClick={undo}>Undo plan</Button>}
        </div>
        {!!rows.length&&<progress aria-label="Tasks completed" value={completed} max={rows.length}/>}
        {!rows.length&&<p className="empty-list">Tasks due today and unfinished work appear here.</p>}
        <div className="day-rows">
          {rows.slice(0,showAll?rows.length:6).map(t=><motion.div key={t.id} className={'day-line'+(t.done?' is-done':'')}
            layout={!reduce} transition={reduce?{duration:0}:{duration:0.24,ease:smoothEase}}>
            <Round title={t.title} done={t.done} onClick={()=>toggle(t)}/>
            <Button onClick={()=>edit('Task',t)} className={t.done?'finished':''}>{t.title}</Button>
            <small className={rowStatus(t)==='Overdue'?'overdue-tag':rowStatus(t)==='Blocked'?'blocked-tag':''}>{rowStatus(t)}</small>
            <Priority task={t} change={prioritize}/>
          </motion.div>)}
        </div>
        <div className="day-foot">
          {rows.length>6&&<Button className="day-link" onClick={()=>expand(!showAll)}>{showAll?'Show less':'Show '+(rows.length-6)+' more'}</Button>}
          <a className="day-link" href="#tasks">All tasks <ArrowUpRight/></a>
        </div>
      </Card>

      <div className="day-side">
        <SchedulePreview {...{google,tasks,today,yesterday,minute}}/>
        <Card className="bento-panel day-list" delay={0.17}>
          <div className="list-title"><h3>Habits</h3><a href="#habits">{daily.length?habitsDone+' of '+daily.length+' done':'Manage'}<ChevronRight/></a></div>
          {!daily.length&&<p className="empty-list">Pick a routine you want to repeat every day.</p>}
          {daily.map(h=><div key={h.id} className={'day-line'+(h.done?' is-done':'')}>
            <Round done={h.done} title={h.name} onClick={()=>check(h.id)}/>
            <Button onClick={()=>edit('Habit',h)} className={h.done?'finished':''}>{h.name}</Button>
          </div>)}
          <Button className="day-link" onClick={()=>edit('Habit')}><Plus/>Add habit</Button>
        </Card>
        <Card className="bento-panel journal-card-link" delay={0.2}>
          <Button className="journal-link" onClick={startJournal}>
            <span className="journal-badge" aria-hidden="true"><Feather/></span>
            <span><strong>Today’s journal</strong><small>Capture a quiet reflection</small></span>
            <ArrowUpRight/>
          </Button>
        </Card>
      </div>
    </div>
  </div>
}

export function Focus({focus,tasks,now,focusMinutes=25}){
  const reduce=useReducedMotion()
  const [length,choose]=useState(focusMinutes)
  const {task}=nextAction(tasks,iso(now),now.getHours()*60+now.getMinutes())
  const {session,remaining}=focus
  const [skipped,skip]=useState([])
  const links=session?session.targetLinks||[]:focusLinks(focus.options,task)
  const linked=focus.options.filter(o=>links.includes(o.key)&&o.start<=iso(now)&&iso(now)<=o.end)
  const seconds=session?remaining:length*60
  const totalSeconds=session?session.minutes*60:length*60
  const progress=totalSeconds>0?Math.min(1,Math.max(0,1-seconds/totalSeconds)):0
  const pad=n=>String(n).padStart(2,'0')
  const todayMin=focus.log.filter(l=>l.date===iso(now)).reduce((n,l)=>n+l.minutes,0)
  const radius=118,circ=2*Math.PI*radius

  return <Card className={'focus-room'+(session?.end?' is-running':'')}>
    <span className="focus-label">{session?(session.end?'Focus session · Live':'Session paused'):'Ready for deep work'}</span>
    <h3>{session?.title||task?.title||'Open focus'}</h3>
    <div className="focus-dial">
      <svg className="focus-ring" viewBox="0 0 260 260" aria-hidden="true">
        <circle className="focus-ring-track" cx="130" cy="130" r={radius}/>
        <motion.circle
          className="focus-ring-progress"
          cx="130" cy="130" r={radius}
          strokeDasharray={circ}
          initial={false}
          animate={{strokeDashoffset:circ*(1-progress)}}
          transition={reduce?{duration:0}:{duration:0.28,ease:smoothEase}}
        />
      </svg>
      <strong>{pad(Math.floor(seconds/60))}:{pad(seconds%60)}</strong>
    </div>
    <div className="focus-controls">{session?<><Button className="mint" onClick={focus.pause}>{session.end?<><Pause/>Pause</>:<><Play/>Resume</>}</Button>
      <Button onClick={focus.reset}><RotateCcw/>End session</Button></>:<>
      {[15,25,45].map(n=><Chip key={n} aria-pressed={length===n} onClick={()=>choose(n)}>{n} min</Chip>)}
      <Button className="mint" onClick={()=>{focus.start(task,length,links.filter(k=>!skipped.includes(k)));skip([])}}><Play/>Start focus</Button></>}</div>
    {!!linked.length&&<div className="focus-links">
      <small>Counts toward</small>
      {linked.map(o=><label key={o.key}>{!session&&<input type="checkbox" checked={!skipped.includes(o.key)}
        onChange={e=>skip(e.target.checked?skipped.filter(k=>k!==o.key):[...skipped,o.key])}/>}{o.label}</label>)}
    </div>}
    <p className="focus-stat"><Flame/>{todayMin} focused minutes today</p>
  </Card>
}

export function Insights({tasks,now,focus}){
  const reduce=useReducedMotion()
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
  const max=Math.max(1,...days.map(d=>d.tasks+d.habits))
  const dateLabel=date=>new Date(date+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})
  const totals=[
    ['Tasks completed',days.reduce((s,d)=>s+d.tasks,0)],
    ['Habit check-ins',days.reduce((s,d)=>s+d.habits,0)],
    ['Minutes focused',days.reduce((s,d)=>s+d.focus,0)]
  ]
  return <div className="insights-shell">
    <div className="kpi-row">
      {totals.map(([label,value],i)=><Card key={label} className="kpi-card" delay={i*0.04}>
        <span className="eyebrow">{label}</span>
        <strong>{value}</strong>
        <small>Last 7 days</small>
      </Card>)}
    </div>
    <Card className="report insight-grid" delay={0.1}>
      <div className="insight-panel">
        <h3>Last seven days</h3>
        <p>Completed tasks and habit check-ins</p>
        <div className="week-chart">{days.map((d,i)=><div key={d.day} className={i===days.length-1?'is-today':''}>
          <strong>{d.tasks+d.habits}</strong>
          <motion.div
            className="week-bar"
            initial={reduce?false:{height:2}}
            animate={{height:Math.max(2,140*(d.tasks+d.habits)/max)}}
            transition={reduce?{duration:0}:{duration:0.22,delay:i*0.01,ease:smoothEase}}
          />
          <span>{d.day}</span>
        </div>)}</div>
        {['tasks','habits','focus'].map((k,i)=><div className="day-line" key={k}>{totals[i][0]}<b>{totals[i][1]}</b></div>)}
      </div>
      <div className="insight-panel">
        <h3>Activity over 13 weeks</h3>
        <p>{dateLabel(history[0].date)} – {dateLabel(history.at(-1).date)}</p>
        <div className="activity-map">
          <div className="weekdays" aria-hidden="true">{days.map(d=><span key={d.day}>{d.day}</span>)}</div>
          <div className="activity">{history.map(d=><button key={d.date} aria-label={d.date+' · '+d.tasks+' tasks, '+d.habits+' habits, '+d.focus+' minutes'}
            title={dateLabel(d.date)} aria-pressed={detail.date===d.date} data-level={Math.min(4,d.tasks+d.habits+Number(d.focus>0))}
            onClick={()=>pick(d.date)}/>)}</div>
        </div>
        <div className="activity-key">Less{[0,1,2,3,4].map(level=><i key={level} data-level={level}/>)}More</div>
        <div className="activity-readout" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.p key={detail.date}
              initial={reduce?false:{opacity:0,y:3}}
              animate={{opacity:1,y:0}}
              exit={reduce?undefined:{opacity:0,y:-2}}
              transition={reduce?{duration:0}:{duration:0.16}}>
              <strong>{dateLabel(detail.date)}</strong> · {detail.tasks} {detail.tasks===1?'task':'tasks'} · {detail.habits} {detail.habits===1?'habit':'habits'} · {detail.focus} min focused
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
    </Card>
  </div>
}

export function Goals({projects,goals,tasks,edit,toggle}){
  const linked=projects.filter(p=>p.goal)
  return <div className="goals-shell">
    <Card className="report bento-panel" delay={0.04}>
      <div className="list-title"><h3>Personal goals</h3><small>{goals.filter(g=>g.done).length} of {goals.length} done</small></div>
      {!goals.length&&<p className="empty-list">Set a goal to track something you want to finish.</p>}
      {goals.map(g=><div key={g.id} className={'day-line'+(g.done?' is-done':'')}><Round title={g.title} done={g.done} onClick={()=>toggle(g)}/>
        <Button className={'goal-name'+(g.done?' finished':'')} onClick={()=>edit('Goal',g)}>{g.title}<small>{termName(g.term)}</small></Button>
        <span className="meter">{progressOf(g)}%<progress max="100" value={progressOf(g)}/></span></div>)}
    </Card>
    <Card className="report bento-panel" delay={0.1}>
      <div className="list-title"><h3>Project goals</h3><small>{linked.length} linked</small></div>
      {!linked.length&&<p className="empty-list">Add a goal to a project to see how its tasks are progressing.</p>}
      {linked.map(p=><div className="day-line" key={p.id}>
        <Button className="goal-name" onClick={()=>edit('Project',p)}>{p.goal}<small>{p.name} · {termName(p.term||'long')}</small></Button>
        <Meter rows={tasks.filter(t=>t.project===p.id)} color="var(--mint)"/>
      </div>)}
      <a className="day-link" href="#projects">Manage projects <ChevronRight/></a>
    </Card>
  </div>
}
