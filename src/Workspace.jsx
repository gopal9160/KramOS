import {Button,Sidebar,Modal,Toast,AnimatePresence,motion} from './ui'
import {useReducedMotion} from 'framer-motion'
import React, {useEffect,useCallback,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Repeat2, Folder, CircleCheck, CircleUser, Layers, Zap, ArrowRight,
  Square, SquareCheck, List, Flame, Sun, Moon, Sunrise, Check, Code, BookOpen, Laptop, Target,
  Coffee, ArrowRightCircle, History, CalendarCheck, Download, AlertCircle, X,
  Briefcase, Brain, Notebook, Pen, CalendarDays, Pencil, FolderOpen} from 'lucide-react'
import {useSaved,forgetHabit,read,currentTasks} from './data'
import {Trash2,Columns3} from 'lucide-react'
import {Board,Checklist,Milestones} from './Mission.jsx'
import QuickTask from './QuickTask'
import {Journal,JournalEditor,entryTitle,todaysEntry} from './Journal'
import {Plus,ArrowUpRight} from 'lucide-react'
import {createsCycle,movementError,withStage,blockers} from './mission.mjs'
import Panel,{Add,Meter} from './Panel'
import Calendar,{iso,shift,Priority} from './Calendar'
import Schedule from './Schedule.jsx'
import Rescue from './Rescue.jsx'
import portrait from './portrait.png'
import './workspace.css'
import './quick.css'
import {Today,Goals,Insights,Focus,useFocus,pages,ReportButton} from './Today.jsx'
import './motion.css'
import {deleteScheduled} from './repeat.mjs'
import {taskList} from './today.mjs'
import {labelTime} from './schedule.mjs'
import {minutes} from './rescue.mjs'
import {parseTask} from './quick.mjs'
import Settings,{preferences} from './Settings'
import {WorkspaceSearch,Backups} from './Tools'
import './tools.css'
import {AccountProvider,AccountButton,AccountPanel} from './Account'
import './navigation.css'
import {useAccount} from './accountState'
import Welcome from './Welcome.jsx'
import {hasWork,snapshot} from './cloudData.mjs'
import {updateGoal,progressOf,toggleGoal} from './goalProgress.mjs'
import Challenges,{TrackingFields} from './Challenges.jsx'
import {checkDay,logTarget,automaticProgress,targetOptions} from './challenges.mjs'

const DailyReport=React.lazy(()=>import('./DailyReport.jsx'))

const routines=['Morning','Afternoon','Evening']
const symbols=[Sunrise,BookOpen,Code,Coffee,Laptop,Target,Moon]
const palette=['#ff816d','#6cb5e1','#40b897','#d58b55','#a692dc','#dd786e','#77a6e8']
const periods=['day','week','month','quarter','year']
const groups=[
  ['Business',Briefcase,'#529fe5',['Projects','Mission Control','Calendar']],
  ['Personal',Brain,'#d86575',['Journals','Habits','Notes']],
  ['Workspace',Layers,'#b589df',['Overview']]
]
const links={'Mission Control':'#tasks'}
const labelDate = date=>date.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})
const matches=(items,item)=>items.some(i=>i.id===item.id)
function upsert(items,item){
  return matches(items,item)?items.map(i=>i.id===item.id?item:i):[item,...items]
}

function Workspace(){
  const {prompt,user,sync,calendarSync}=useAccount()
  const [defaults,setDefaults]=useState(()=>preferences(user))
  const focusMinutes=defaults.minutes
  const route=()=>Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):location.hash?'workspace':preferences(user).home
  const [page,navigate]=useState(route)
  const [goals,setGoals]=useSaved('goals')
  const [challenges,setChallenges]=useSaved('challenges')
  const options=React.useMemo(()=>targetOptions(challenges),[challenges])
  const focus=useFocus(options)
  useEffect(()=>{
    const change=()=>{
      navigate(route())
      if(['#notes','#overview'].includes(location.hash)){
        requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView())
      }else window.scrollTo(0,0)
    }
    if(['#notes','#overview'].includes(location.hash))change()
    window.addEventListener('hashchange',change)
    return ()=>window.removeEventListener('hashchange',change)
  },[])
  useEffect(()=>{document.title=pages[page][0]+' · KramOS'},[page])
  const [now,tick]=useState(()=>new Date())
  useEffect(()=>{
    const refresh=()=>tick(new Date())
    const clock=setInterval(refresh,10000)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(clock);window.removeEventListener('focus',refresh)}
  },[])
  const today=iso(now)
  const [projects,setProjects]=useSaved('projects')
  const [records,setTasks]=useSaved('tasks')
  const automatic=React.useMemo(()=>automaticProgress(options,records,focus.log),[options,records,focus.log])
  const minute=now.getHours()*60+now.getMinutes()
  const tasks=React.useMemo(()=>taskList(records,today,minute),[records,today,minute])
  const [habits,setHabits]=useSaved('routines')
  const [journals,setJournals]=useSaved('journals')
  const [drafts,setDrafts]=useSaved('journalDrafts')
  const [writing,setWriting]=useState(false)
  const quiet=page==='journals'&&writing
  useEffect(()=>{if(page!=='journals')setWriting(false)},[page])
  function clearDraft(id){
    setDrafts(drafts.filter(d=>d.id!==id))
  }
  const [notes,setNotes]=useSaved('notes')
  const [profile,setProfile]=useSaved('profile','My workspace')
  const [confirming,confirmDelete]=useState(false)
  const habitKey='habits.'+now.toDateString()
  const [done,setDone]=useSaved(habitKey)
  const [period,changePeriod]=useState('day')
  const [routine,changeRoutine]=useState('All')
  const [status,changeStatus]=useState('active')
  const [view,changeView]=useState('Open')
  const [project,select]=useState(null)
  useEffect(()=>{
    if(project!==null&&!projects.some(p=>p.id===project))select(null)
  },[projects,project])
  const [editor,setEditor]=useState(()=>prompt?{kind:'Account',item:{}}:null)
  const [planning,plan]=useState(false)
  useEffect(()=>{
    if(!editor&&!planning&&!quiet&&sync?.deferred)sync.flush(true)
  },[editor,planning,quiet,sync])
  const [lastPlan,remember]=useState(null)
  const [notice,notify]=useState(null)
  const dismiss=useCallback(()=>notify(null),[])
  const closeEditor=()=>setEditor(null)
  const reduced=useReducedMotion()
  function commitTasks(next,task,message){
    setTasks(next)
    notify({id:crypto.randomUUID(),message,task,after:next,undo:()=>{
      if(currentTasks(next)) setTasks(records)
    }})
  }
  const [items,setItems]=useState([])
  const edit=(kind,item={})=>{
    if(kind==='Journal'){
      item=drafts.find(d=>d.id===item.id)??{
        id:crypto.randomUUID(),date:today,period:'day',cover:journals.length%3,...item
      }
    }
    setItems(item.subtasks??item.milestones??[])
    confirmDelete(false);setEditor({kind,item})
  }
  useEffect(()=>{
    const params=new URLSearchParams(location.search)
    const type=params.get('edit')
    const records={Task:tasks,Project:projects,Habit:habits,Journal:journals,Note:notes}
    if(!Object.hasOwn(records,type)) return
    const id=params.get('id')
    const entry=records[type].find(r=>String(r.id)===id)
    if(entry||!id) edit(type,entry)
    history.replaceState(null,'','/#'+type.toLowerCase()+'s')
    navigate(route())
  },[])
  function remove(whole=false){
    const {kind,item}=editor
    const keep=r=>r.id!==item.id
    if(kind==='Project'){
      setTasks(records.map(t=>t.project===item.id?{...t,project:null}:t))
      setProjects(projects.filter(keep))
      select(null)
    }
    if(kind==='Task'){
      const series=whole||!!item.repeat?.length
      commitTasks(deleteScheduled(records,item,series),item,series?'Series deleted':item.seriesId!=null?'Occurrence deleted':'Task deleted')
    }
    if(kind==='Goal') setGoals(goals.filter(keep))
    if(kind==='Challenge')setChallenges(challenges.filter(keep))
    if(kind==='Target')setChallenges(challenges.map(c=>c.id===item.challengeId?
      {...c,targets:c.targets.filter(keep)}:c))
    if(kind==='Habit'){
      forgetHabit(item.id)
      setHabits(habits.filter(keep))
    }
    if(kind==='Note') setNotes(notes.filter(keep))
    if(kind==='Journal'){
      if(confirming!=='discard')setJournals(journals.filter(keep))
      clearDraft(item.id)
    }
    closeEditor()
  }
  useEffect(()=>{
    function shortcut(e){
      if(e.altKey && e.code==='KeyN' && !e.repeat && !document.querySelector('dialog[open]')){
        e.preventDefault()
        if(page==='tasks')newTask()
        else edit('Task',{date:iso(new Date())})
      }
      if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){
        e.preventDefault()
        if(!document.querySelector('dialog[open]')) edit('Search')
      }
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[page,view,project,today])
  function move(t,stage){
    const issue=movementError(t,stage,tasks)
    if(issue) return alert(issue)
    const updated={...withStage(t,stage),completedOn:stage==='Done'?today:null}
    commitTasks(upsert(records,updated),updated,stage==='Done'?'Task completed':'Task moved')
  }
  const toggle=t=>move(t,t.done?'To do':'Done')
  function prioritize(t,priority){
    const updated={...t,priority}
    commitTasks(upsert(records,updated),updated,'Priority updated')
  }
  const check=name=>setDone(done.includes(name)?done.filter(n=>n!==name):[...done,name])
  const visit=index=>{
    select(index)
    changeView('All')
    location.hash='tasks'
  }
  function save(e){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    const data=Object.fromEntries(form)
    const {kind,item}=editor
    const title=(data.savedTitle??data.title).trim()
    delete data.savedTitle
    if(!title) return
    const record={id:crypto.randomUUID(),...item,...data,title}
    if(kind==='Target'){
      const target={id:record.id,title,goal:Number(data.goal),log:item.log||{},
        tracking:data.tracking,linkedOnly:!!data.linkedOnly}
      setChallenges(challenges.map(c=>c.id===item.challengeId?
        {...c,targets:upsert(c.targets||[],target)}:c))
    }
    if(kind==='Challenge'){
      const days=Number(data.days)
      const checks=item.checks||[]
      const logged=[...checks,...(item.targets||[]).flatMap(t=>Object.keys(t.log))]
      if(logged.some(d=>d<data.start||Date.parse(d)-Date.parse(data.start)>=days*86400000)){
        return alert('Keep all check-ins and target entries inside the challenge dates.')
      }
      setChallenges(upsert(challenges,{...record,days,checks}))
    }
    if(kind==='Task'){
      if((data.meeting||data.fixed)&&(!data.date||!data.time)) return alert('Fixed tasks and meetings need a date and start time.')
      const selected=new Set(form.getAll('dependsOn'))
      const dependsOn=tasks.filter(t=>selected.has(String(t.id))).map(t=>t.id)
      if(createsCycle(tasks,record.id,dependsOn)) return alert('These tasks would depend on each other. Remove a dependency to save.')
      const task=withStage({...record,dependsOn,subtasks:items,project:projects.find(p=>String(p.id)===data.project)?.id??null,
        meeting:!!data.meeting,fixed:!!data.fixed,split:!!data.split,duration:Number(data.duration)},data.stage)
      delete task.stage
      delete task.repeatDay
      const links=form.getAll('targetLinks')
      if(links.length)task.targetLinks=links
      else delete task.targetLinks
      const days=form.getAll('repeatDay').map(Number)
      if(days.length)task.repeat=days
      else{
        delete task.repeat
        delete task.until
        delete task.skipped
      }
      const issue=movementError(task,data.stage,tasks)
      if(issue) return alert(issue)
      task.completedOn=task.done?item.completedOn||today:null
      let next=upsert(records,task)
      if(item.repeat&&!days.length){
        next=next.map(t=>{
          if(t.seriesId!==item.id)return t
          const {seriesId,originalDate,...single}=t
          return single
        })
      }
      commitTasks(next,task,days.length?'Series saved':item.id!=null?'Updated':task.meeting?'Meeting added':'Task added')
      // Keep the current list and project when the saved item still belongs
      // there. Edits in Calendar or Today shouldn't reset the Tasks page.
      if(page==='tasks'||page==='workspace'){
        if(!inView(task))changeView('All')
        if(project!==null&&project!==task.project)select(null)
      }
    }
    if(kind==='Project'){
      const entry={id:record.id,name:title,status:data.status,date:data.date,goal:data.goal.trim(),term:data.term,milestones:items}
      setProjects(matches(projects,entry)?upsert(projects,entry):[...projects,entry])
      changeStatus(entry.status)
    }
    if(kind==='Habit'){
      if(habits.some(h=>h.name===title&&h.id!==item.id)) return alert('Choose a different habit name.')

      setHabits(upsert(habits,{name:title,id:record.id,routine:data.routine,icon:item.icon??habits.length%7}))
      changeRoutine('All')
    }
    if(kind==='Profile') setProfile(title)
    if(kind==='Goal') setGoals(upsert(goals,updateGoal({...item,id:record.id,title,term:data.term},data.progress,today)))
    if(kind==='Note') setNotes(upsert(notes,record))
    closeEditor()
  }
  const pending=tasks.filter(t=>!t.done)
  function inView(t){
    if(view==='Today') return t.date===today
    if(view==='Tomorrow') return t.date===iso(shift(now,1))
    if(view==='Priorities') return t.priority==='P1'
    if(view==='Inbox') return !t.date
    if(view==='Open') return !t.done
    return true
  }
  const visible=tasks.filter(t=>(project===null||t.project===project)&&inView(t))
  const daily=habits.map(h=>({...h,done:done.includes(h.id)}))
  const newTask=()=>edit('Task',{project:project??null,date:view==='Inbox'?'':view==='Tomorrow'?iso(shift(now,1)):today,priority:view==='Priorities'?'P1':'P2'})
  const journal=()=>edit('Journal',{date:today,period})
  const start=()=>edit('Journal',todaysEntry(journals,drafts,today)??{date:today,period:'day'})
  const {kind,item}=editor||{}
  const rescue=()=>{tick(new Date());plan(true)}
  const undo=lastPlan?.after===records?()=>{
    if(currentTasks(records))setTasks(lastPlan.before)
    remember(null)
  }:null
  function capture(raw){
    const {title,day,time,duration,priority}=parseTask(raw)
    const task={id:crypto.randomUUID(),title,date:day==='tomorrow'?iso(shift(now,1)):today,
      time:time||'',duration:duration||30,priority:priority||'P2',done:false,project:null}
    commitTasks([task,...records],task,'Task added')
  }
  const standalone=['today','goals','challenges','focus','insights','calendar','journals','settings'].includes(page)
  return <>
    <Sidebar pages={pages} page={page} profile={profile} edit={edit} session={focus.session}
      account={<AccountButton open={()=>edit('Account')}/>}/>
    <motion.main initial={reduced?false:{opacity:0}} animate={{opacity:1}} transition={{duration:reduced?0:.16}} className={'screen screen-'+page} key={page}>
      {page==='journals'&&<Journal entries={journals} {...{drafts,today,tasks}} onWriting={setWriting}
        save={entry=>{
          setJournals(upsert(journals,{...entry,title:entryTitle(entry)}))
          if(matches(drafts,entry))clearDraft(entry.id)
        }}
        remove={id=>{
          setJournals(journals.filter(j=>j.id!==id))
          clearDraft(id)
        }}/>}
      {page!=='today'&&page!=='journals'&&page!=='calendar'&&<header><h1>{pages[page][0]}</h1>
        <div className="day-actions">
          {page==='goals'&&<Button className="mint" onClick={()=>edit('Goal')}><Plus/>Add goal</Button>}
          {page==='challenges'&&<Button className="mint" onClick={()=>edit('Challenge')}><Plus/>New challenge</Button>}
          {page==='insights'&&<ReportButton edit={edit}/>}
          {page==='workspace'&&<Button className="outline" onClick={start}><ArrowRight/>Start your day</Button>}
          {!standalone&&<Button className={page==='tasks'?'new quick-add':'secondary quick-add'} onClick={page==='tasks'?newTask:()=>edit('Task',{date:today,project})}><Plus/>Add task <kbd>Alt N</kbd></Button>}
          {!standalone&&<Button className="rescue-trigger" onClick={rescue}><Zap/>Rescue My Day</Button>}
          {undo && <Button onClick={undo}>Undo plan</Button>}
        </div>
      </header>}
      {page==='today'&&<Today {...{now,tasks,daily,check,toggle,edit,focus,rescue,undo,capture,prioritize,focusMinutes}} startJournal={start}/>}
      {page==='focus'&&<Focus {...{focus,tasks,now,focusMinutes}}/>}
      {page==='settings'&&<Settings {...{profile,setProfile,defaults,setDefaults,edit}}/>}
      {page==='challenges'&&<Challenges {...{challenges,today,edit,automatic}}
        log={(row,id,date,n)=>setChallenges(upsert(challenges,logTarget(row,id,date,n,today)))}
        toggle={(row,date)=>setChallenges(upsert(challenges,checkDay(row,date,today)))}/>}
      {page==='insights'&&<Insights {...{tasks,now,focus}}/>}
      {page==='goals'&&<Goals {...{goals,projects,tasks,edit}} toggle={g=>setGoals(upsert(goals,toggleGoal(g,today)))}/>}
      {page==='calendar'&&<Schedule {...{records,projects,edit,toggle,now,rescue,undo}}
        reschedule={(t,changes)=>{
          const next={...t,...changes}
          commitTasks(upsert(records,next),next,'Schedule updated')
        }}
        requestDelete={task=>{confirmDelete(true);setEditor({kind:'Task',item:task,direct:true})}}/>}
      {!standalone&&<div className="columns">
        {page==='workspace'&&<aside>
          <div className="clock">Local time
            <div><b>{String(now.getHours()).padStart(2,'0')}</b>:<b>{String(now.getMinutes()).padStart(2,'0')}</b></div>
            <span>{now.toLocaleDateString('en-US',{weekday:'long'})} | {labelDate(now)}</span>
          </div>
          <Panel title="Overview" icon={CircleUser} add={start} addLabel="Journal">
            <article className="profile">
              <div><img src={portrait} alt=""/></div>
              <Button onClick={()=>edit('Profile',{title:profile})}><CircleUser/>{profile}<Pencil/></Button>
              <p>{labelDate(now)}</p>
              <em>Habits</em>
              {!daily.length&&<Add onClick={()=>edit('Habit')}>Add habit</Add>}
              {daily.map(h=>{const Icon=symbols[h.icon];return <Button key={h.id} onClick={()=>check(h.id)} className={h.done?'finished':''}><Icon color={palette[h.icon]}/>{h.name}</Button>})}
              <em>Tasks</em>
              {pending.slice(0,5).map(t=><Button key={t.id} onClick={()=>edit('Task',t)}><Check/>{t.title}</Button>)}
              {!pending.length&&'No open tasks'}
              {!!(daily.length||tasks.length)&&<div className="profile-progress">
                {!!daily.length&&<><em>Habit progress</em><Meter rows={daily} color="var(--mint)"/></>}
                {!!tasks.length&&<><em>Task progress</em><Meter rows={tasks} color="#7dbbea"/></>}
              </div>}
            </article>
            <a href="#journals">Open journal <ArrowRight/></a>
          </Panel>
          <Panel title="Areas" icon={Layers} tools={false}>
            {groups.map(([name,Icon,color,pages])=><details key={name} open>
              <summary><Icon color={color}/>{name} <small>{pages.length}</small></summary>
              {pages.map(page=><a key={page} onClick={()=>{if(page==='Mission Control'){changeView('Board');select(null)}}} href={links[page]||'#'+page.toLowerCase()}><Icon color={color}/>{page}</a>)}
              {notes.filter(n=>n.area===name).map(n=><Button key={n.id} onClick={()=>edit('Note',n)}><Notebook/>{n.title}</Button>)}
              <Add onClick={()=>edit('Note',{area:name})}>Add note</Add>
            </details>)}
          </Panel>
          <Panel title="Notes" icon={Zap} tools={false}>
            <Button className="outline" onClick={()=>edit('Note')}><Pen/>New Note</Button>
            {notes.map(n=><Button key={n.id} onClick={()=>edit('Note',n)}><Pencil/>{n.title}</Button>)}
          </Panel>
        </aside>}
        <div className="stack">
          {page==='workspace'&&<Panel title="Journals" addLabel="New journal" icon={BookOpen} tabs={periods.map(p=>[p])} tab={period} change={changePeriod} add={journal}>
            {filter=><div className="gallery">{filter(journals.filter(j=>j.period===period)).map(j=>
              <Button className="journal" key={j.id} onClick={()=>edit('Journal',j)}>
                <span className={'cover art'+(j.cover??0)}/><b><CalendarDays color={['#e4b450','#e2914d','#dc6358'][j.cover??0]}/>{entryTitle(j)}<Pencil className="hint"/></b>
                <Meter rows={j.date===today?daily:habitHistory(j.date,habits)}/><Meter rows={tasks.filter(t=>t.date===j.date)} color="#4281a7"/>
              </Button>)}<Add onClick={journal}>Add entry</Add></div>}
          </Panel>}
          {(page==='workspace'||page==='habits')&&<Panel title="Habits" addLabel="New habit" icon={Repeat2} tabs={[['All',List],['To-do',Square],['Completed',SquareCheck]]} tab={routine} change={changeRoutine} add={()=>edit('Habit')}>
            {filter=><>{filter(daily.filter(h=>routine==='To-do'?!h.done:routine==='Completed'?h.done:true)).map(h=>{
              const Icon=symbols[h.icon], Time=[Sunrise,Sun,Moon][routines.indexOf(h.routine)]
              return <div className="record" key={h.id}>
                <Button className={h.done?'finished':''} onClick={()=>edit('Habit',h)}><Icon color={palette[h.icon]}/>{h.name}<Pencil className="hint"/></Button>
                <small><Time color="#edbc70"/>{h.routine} Routine</small>
                <Button className="done" aria-pressed={h.done} onClick={()=>check(h.id)}>{h.done?'Undo':'Done'}</Button>
              </div>
            })}<Add onClick={()=>edit('Habit')}>Add habit</Add></>}
          </Panel>}
          {(page==='workspace'||page==='projects')&&<Panel title="Projects" addLabel="New project" icon={Folder} tabs={[[ 'active',FolderOpen],['upcoming',ArrowRight],['later',History]]} tab={status} change={changeStatus} add={()=>edit('Project',{status})}>
            {filter=><div className="gallery">{filter(projects.filter(p=>p.status===status)).map(p=>{
              const i=p.id
              return <article className="project" key={p.id}>
                <Button onClick={()=>visit(i)}><Folder/>{p.name}</Button>
                <Button title="Edit project" onClick={()=>edit('Project',p)}><Pencil/></Button>
                <Milestones project={p} save={next=>setProjects(upsert(projects,next))}/>
                <Meter rows={tasks.filter(t=>t.project===i)} color="#4281a7"/>
              </article>})}<Add onClick={()=>edit('Project',{status})}>Add project</Add></div>}
          </Panel>}
          {(page==='workspace'||page==='tasks')&&<Panel title="Tasks" addLabel="New task" icon={CircleCheck} tabs={[['Board',Columns3],['Today',CalendarCheck],['Tomorrow',ArrowRightCircle],['Priorities',Flame],['Inbox',Download],['Open',AlertCircle],['All',List]]} tab={view} change={changeView} add={page==='workspace'?newTask:null}>
            {filter=><>{project!==null&&<Button onClick={()=>select(null)}>{projects.find(p=>p.id===project)?.name}<X/></Button>}
              {view==='Board'?<Board rows={filter(visible)} tasks={tasks} projects={projects} edit={edit} move={move} add={newTask}/>:<>
              {filter(visible).map(t=><div className="record task" key={t.id}>
                <Button className={t.done?'finished':''} onClick={()=>edit('Task',t)}>{t.title}<Pencil className="hint"/></Button>
                {!!blockers(t,tasks).length&&<small className="waiting">Blocked</small>}
                {!!t.subtasks?.length&&<small>{t.subtasks.filter(s=>s.done).length}/{t.subtasks.length}</small>}
                <span><Folder/>{projects.find(p=>p.id===t.project)?.name || 'No project'}</span>
                <time>{t.time&&labelTime(minutes(t.time))+' · '}{t.duration||30}m</time><Priority task={t} change={prioritize}/>
                <input aria-label={'Complete '+t.title} type="checkbox" checked={t.done} onChange={()=>toggle(t)}/>
              </div>)}<Add onClick={newTask}>Add task</Add></>}</>}
          </Panel>}
          {page==='workspace'&&<Calendar records={records} projects={projects} edit={edit} toggle={toggle} now={now}
            requestDelete={task=>{confirmDelete(true);setEditor({kind:'Task',item:task,direct:true})}}/>}
        </div>
      </div>}
    </motion.main>
    {!quiet&&<>
    <AnimatePresence>
    {planning&&<Rescue key={today} records={records} now={now} close={()=>plan(false)} apply={updated=>{
      remember({before:records,after:updated})
      setTasks(updated)
      plan(false)
      select(null)
      changeView('Today')
      if(!['today','workspace','calendar'].includes(page)) location.hash='tasks'
    }}/>}
    </AnimatePresence>
    <AnimatePresence>
      {notice?.after===records&&<Toast key={notice.id} notice={notice} dismiss={dismiss}
        edit={records.includes(notice.task)?()=>{edit('Task',notice.task);dismiss()}:null}/>}
    </AnimatePresence>
    <AnimatePresence mode="wait">
    {kind==='Report'?<Modal key="Report" aria-labelledby="report-title" close={closeEditor} className="daily-report">
      <React.Suspense fallback={<p role="status" id="report-title">Preparing daily report…</p>}>
        <DailyReport {...{today,records,tasks,goals,projects,challenges,automatic}} challenge={item.challenge} log={focus.log} account={user?.id} close={closeEditor}/>
      </React.Suspense>
    </Modal>:editor?<Modal key={kind} aria-labelledby="editor-title" close={closeEditor} className={kind==='Task'?'task-dialog':kind==='Journal'?'journal-dialog':''}>
      <Button className="close" aria-label="Close" onClick={()=>closeEditor()}><X/></Button>
        <h3 id="editor-title">{confirming==='discard'?'Discard draft':confirming?'Delete '+kind.toLowerCase():kind==='Account'?(user?'Account and sync':'Sign in'):kind==='Journal'?'Journal':kind==='Profile'?'Profile and backups':kind==='Menu'?'All pages':kind==='Search'?'Search workspace':(item.id!=null?'Edit ':'New ')+kind}</h3>
        {confirming?<div className="confirm-delete">
          {kind==='Task'&&calendarSync?.enabled&&item.date&&<p>This will also delete any linked event from Google Calendar.</p>}
          <p>{confirming==='discard'?'Discard unsaved changes? Any previously saved entry will remain.':'Delete “'+(kind==='Journal'?entryTitle(item):item.title??item.name)+'”?'}</p>
          {kind==='Project'&&<p>Linked tasks will be kept without a project.</p>}
          {kind==='Task'&&(item.seriesId!=null||!!item.repeat?.length)&&<p>Deleting the series removes all dates, including completed and edited occurrences.</p>}
          {kind==='Task'&&item.seriesId==null&&!item.repeat?.length&&<p>This removes the task from your calendar, list and board, including its subtasks and dependency links.</p>}
          {kind==='Habit'&&<p>This also removes its check-in history.</p>}
          {kind==='Challenge'&&<p>This also removes all its check-ins and target history.</p>}
          {kind==='Target'&&<p>This also removes its daily progress history.</p>}
          <div className="editor-actions"><Button onClick={()=>editor.direct?closeEditor():confirmDelete(false)}>Cancel</Button>
          {item.seriesId!=null&&<Button className="danger" onClick={()=>remove(true)}>Delete series</Button>}
          <Button className="danger" onClick={()=>remove()}>{confirming==='discard'?'Confirm discard':item.seriesId!=null?'This one only':item.repeat?.length?'Delete series':'Confirm delete'}</Button></div>
        </div>:null}
        {editor.direct?null:kind==='Account'?<AccountPanel close={closeEditor}/>:kind==='Search'||kind==='Menu'?<WorkspaceSearch {...{pages,edit,today}} close={closeEditor} menu={kind==='Menu'}
          collections={{Task:tasks,Project:projects,Goal:goals,Challenge:challenges,Habit:habits,Note:notes,Journal:[...drafts,...journals.filter(j=>!matches(drafts,j))]}}/>
        :kind==='Journal'?<JournalEditor {...{item,tasks,today}} hidden={!!confirming}
          original={matches(journals,item)} draft={matches(drafts,item)}
          saveDraft={next=>setDrafts(upsert(drafts,next))}
          discard={()=>confirmDelete('discard')} remove={()=>confirmDelete(true)}
          saveEntry={next=>{
            setJournals(upsert(journals,next))
            clearDraft(next.id)
            changePeriod(next.period)
            closeEditor()
          }}/>:kind==='Task'?<form hidden={confirming} onSubmit={save}>
          <QuickTask key={item.id??'new'} item={item} targetOptions={options} series={records.find(t=>t.id===item.seriesId&&t.repeat)}
            editSeries={()=>edit('Task',records.find(t=>t.id===item.seriesId))} projects={projects} tasks={tasks} items={items} setItems={setItems} now={now} remove={()=>confirmDelete(true)}/>
        </form>:<form hidden={confirming} key={kind} onSubmit={save}>
          <label>{kind==='Profile'?'Display name':kind==='Target'?'What are you counting?':'Title'}<input required autoFocus name="title" pattern=".*\S.*" defaultValue={item.title??item.name} placeholder={kind==='Target'?'DSA problems, study hours or projects':undefined}/></label>
          {kind==='Target'&&<label>Target total<input type="number" min="0.01" step="0.01" max="9999999" required name="goal" defaultValue={item.goal} placeholder="300"/></label>}
          {kind==='Target'&&<TrackingFields item={item}/>}
          {kind==='Project'&&<label>Date<input type="date" name="date" defaultValue={item.date}/></label>}
          {kind==='Challenge'&&<>
            <label>Days<input type="number" min="1" max="365" required name="days" defaultValue={item.days??30}/></label>
            <label>Start date<input type="date" min="1900-01-01" max="9998-12-31" required name="start" defaultValue={item.start||today}/></label>
          </>}
          {kind==='Note'&&<Options name="area" values={['',...groups.map(g=>g[0])]} value={item.area}/>}
          {kind==='Habit'&&<Options name="routine" values={routines} value={item.routine}/>}
          {kind==='Project'&&<label>Goal<input name="goal" defaultValue={item.goal} placeholder="Optional project goal"/></label>}
          {(kind==='Goal'||kind==='Project')&&<label>Goal horizon
            <select name="term" defaultValue={item.term||(kind==='Project'?'long':'short')}>
              <option value="short">Short-term</option><option value="long">Long-term</option>
            </select>
          </label>}
          {kind==='Goal'&&<label>Progress (%)<input type="number" name="progress" defaultValue={progressOf(item)} min="0" max="100" step="1"/></label>}
          {kind==='Project'&&<Options name="status" values={['active','upcoming','later']} value={item.status}/>}
          {kind==='Project'&&<Checklist label="Milestone" items={items} onChange={setItems}/>}
          {kind==='Note'&&<label>Notes<textarea rows="6" name="body" defaultValue={item.body}/></label>}
          <div className="editor-actions">
            <Button className="new">Save</Button>
            {item.id!=null&&<Button type="button" className="danger" onClick={()=>confirmDelete(true)}><Trash2/>Delete</Button>}
          </div>
        </form>}
        {kind==='Profile'&&<><a href="#settings" onClick={closeEditor}>Settings and account <ArrowUpRight/></a><Backups/><a href="#welcome" onClick={closeEditor}>Welcome and help <ArrowUpRight/></a>
          <a href="#privacy" onClick={closeEditor}>How your data is stored <ArrowUpRight/></a></>}
    </Modal>:null}
    </AnimatePresence>
    </>}
  </>
}
function habitHistory(date,habits){
  const names=read('habits.'+new Date(date+'T12:00:00').toDateString())
  return habits.map(h=>({done:names.includes(h.id)}))
}
function Options({name,values,value}){
  return <label>{name}<select name={name} defaultValue={value}>{values.map(v=><option key={v}>{v}</option>)}</select></label>
}
function Entry(){
  const {user,prompt}=useAccount()
  function route(){
    if(['#privacy','#terms','#contact','#welcome'].includes(location.hash))return location.hash
    if(location.hash||user||prompt||localStorage.getItem('kramos.started')||
      new URLSearchParams(location.search).has('edit'))return ''
    return hasWork(snapshot(localStorage))?'':'#welcome'
  }
  const [screen,setScreen]=useState(route)
  useEffect(()=>{
    const go=()=>{
      const next=route()
      setScreen(next)
      if(next)window.scrollTo(0,0)
    }
    window.addEventListener('hashchange',go)
    return ()=>window.removeEventListener('hashchange',go)
  },[user,prompt])
  useEffect(()=>{
    if(screen==='#welcome'&&!location.hash)history.replaceState(history.state,'','#welcome')
    if(!screen){
      try{localStorage.setItem('kramos.started','1')}catch{}
    }
    window.scrollTo(0,0)
  },[screen])
  return screen?<Welcome screen={screen}/>:<Workspace/>
}
export function mount(recover){
  createRoot(document.getElementById('root'),{onUncaughtError:error=>{
    console.error(error)
    setTimeout(recover,0)
  }}).render(<AccountProvider><Entry/></AccountProvider>)
}
