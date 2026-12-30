import {Button} from './ui'
import React, {useState} from 'react'
import {CalendarDays, CalendarRange, ListChecks, Folder, Video, ChevronLeft, ChevronRight, Check, Trash2} from 'lucide-react'
import Panel from './Panel'
import {expand} from './repeat.mjs'
import {GoogleEvent,useGoogleCalendar} from './GoogleCalendar'

export function iso(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
export function shift(date, n) {
  return new Date(date.getFullYear(),date.getMonth(),date.getDate()+n)
}
export function Priority({task,change}) {
  if(change)return <select className={'rank '+(task.priority||'P2')} value={task.priority||'P2'}
    aria-label={'Priority of '+task.title} onChange={e=>change(task,e.target.value)}>
    <option value="P1">High</option><option value="P2">Normal</option><option value="P3">Low</option>
  </select>
  return <span className={'priority '+(task.priority || 'P2')}>{task.priority || 'P2'}</span>
}

export default function Calendar({records, projects, edit, toggle, now, requestDelete}) {
  const [view,setView]=useState('All tasks')
  const [chosenDate,move]=useState(null)
  const cursor=chosenDate??now
  const [undated,show]=useState(false)
  const week = view==='Weekly Tasks'
  const month = cursor.getMonth()
  const year = cursor.getFullYear()
  const first = week ? cursor : new Date(year,month,1)
  const start = shift(first,-first.getDay())
  const count = week ? 7 : 7*Math.ceil((first.getDay()+new Date(year,month+1,0).getDate())/7)
  const step = n => move(week ? shift(cursor,n*7) : new Date(year,month+n,1))
  const google=useGoogleCalendar(iso(start),iso(shift(start,count-1)))
  const [selected,inspect]=useState(null)
  const event=google.rows.find(t=>t.id===selected)
  const tasks=[...expand(records,iso(start),iso(shift(start,count-1))),...google.rows]
  const rows = view==='Projects' ? projects : view==='Meetings' ? tasks.filter(t=>t.meeting) : tasks
  const missing = rows.filter(t=>!t.date)
  const open = item=>edit(view==='Projects'?'Project':'Task',item)
  const create = date=>open({date,meeting:view==='Meetings'})
  const deleteButton = task => <Button type="button" className="calendar-delete"
    title="Delete task" aria-label={'Delete '+task.title} onClick={()=>requestDelete(task)}>
    <Trash2/>
  </Button>
  return <Panel title="Calendar" icon={CalendarDays} tabs={[[ 'Weekly Tasks',CalendarRange],['All tasks',ListChecks],['Projects',Folder],['Meetings',Video]]}
    tab={view} change={setView} add={()=>create(iso(cursor))} addLabel={view==='Projects'?'New project':view==='Meetings'?'New meeting':'New task'}
    action={<Button aria-pressed={undated} onClick={()=>show(!undated)}>No date ({missing.length})</Button>}>
    {event&&<GoogleEvent event={event} close={()=>inspect(null)}/>}
    {undated && <div>{missing.length?missing.map(item=><div className="calendar-actions" key={item.id}>
      <Button onClick={()=>open(item)}>{item.title||item.name}</Button>
      {view!=='Projects'&&deleteButton(item)}
    </div>):'Everything is scheduled'}</div>}
    <div className="dates"><b>{cursor.toLocaleString('en-US',{month:'long',year:'numeric'})}</b>
      <Button aria-label="Previous" onClick={()=>step(-1)}><ChevronLeft/></Button>
      <Button onClick={()=>move(null)}>Today</Button>
      <Button aria-label="Next" onClick={()=>step(1)}><ChevronRight/></Button>
    </div>
    <div className="scroll"><div className="calendar">
      {'Sun Mon Tue Wed Thu Fri Sat'.split(' ').map(d=><small key={d}>{d}</small>)}
      {Array.from({length:count},(_,i)=>{
        const day=shift(start,i)
        const date=iso(day)
        return <div key={date} className="cell" onClick={e=>{if(e.target===e.currentTarget) create(date)}}>
          <Button className={date===iso(now)?'current':day.getMonth()!==month?'outside':''} aria-label={'Add on '+date} onClick={()=>create(date)}>
            {day.getDate()===1?day.toLocaleString('en-US',{month:'short'})+' ':''}{day.getDate()}
          </Button>
          {rows.filter(t=>t.date===date).sort((a,b)=>(a.time||'z').localeCompare(b.time||'z')).map(t=>t.google?
          <article key={t.id} data-google="true">
            <Button onClick={()=>inspect(t.id)} title={t.title+' · Google Calendar'}><CalendarDays color={t.googleColor}/><span>{t.title}</span></Button>
            <time>{t.time||'All day'} · Google Calendar</time>
          </article>:<article key={t.id??t.name}>
            <Button onClick={()=>open(t)} title={t.title||t.name}>{t.name?<Folder/>:<Check/>}<span>{t.title||t.name}</span></Button>
            {!t.name && <>
              {t.time&&<time>{t.time} · {t.duration||30}m</time>}
              <span><Folder/>{projects.find(p=>p.id===t.project)?.name||'No project'}</span><Priority task={t}/>
              <div className="calendar-actions">
                <label><input type="checkbox" checked={t.done} onChange={()=>toggle(t)}/>Done</label>
                {deleteButton(t)}
              </div>
            </>}
          </article>)}
        </div>
      })}
    </div></div>
  </Panel>
}
