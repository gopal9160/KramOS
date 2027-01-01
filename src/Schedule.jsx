import React,{useLayoutEffect,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Plus,Trash2,Zap,Check,Repeat2} from 'lucide-react'
import {useReducedMotion} from 'framer-motion'
import {Button,Chip,motion,spring,gentleSpring} from './ui'
import {iso,shift} from './Calendar'
import {clock} from './rescue.mjs'
import {eventColor,labelTime,segments,layout} from './schedule.mjs'
import './schedule.css'
import {expand,plusDays} from './repeat.mjs'
import {CalendarConnection,GoogleEvent,useGoogleCalendar} from './GoogleCalendar'
import {googleInk} from './googleEvents.mjs'

const hours=Array.from({length:24},(_,i)=>i)
const local=date=>new Date(date+'T12:00:00')
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
const dayLabel=day=>day.toLocaleString('en-US',{weekday:'short'})
const monthLabel=day=>day.toLocaleString('en-US',{month:'long',year:'numeric'})
const percent=n=>n/1440*100+'%'
function minuteAt(col,y){
  const box=col.getBoundingClientRect()
  return clamp(Math.floor((y-box.top)/box.height*96)*15,0,1425)
}

export default function Schedule({records,projects,edit,now,toggle,reschedule,requestDelete,rescue,undo}){
  const [view,setView]=useState('Day')
  const [chosenDate,move]=useState(null)
  const cursor=chosenDate??now
  const [filter,select]=useState('All tasks')
  const [undated,show]=useState(false)
  const [preview,draw]=useState(null)
  const drag=useRef(null),skipClick=useRef(false),scroll=useRef(null)
  const reduce=useReducedMotion()
  const month=view==='Month',week=view==='Week',project=filter==='Projects'
  const first=month?new Date(cursor.getFullYear(),cursor.getMonth(),1):cursor
  const start=month||week?shift(first,-first.getDay()):cursor
  const count=month?7*Math.ceil((first.getDay()+new Date(first.getFullYear(),first.getMonth()+1,0).getDate())/7):week?7:1
  const from=iso(start),to=iso(shift(start,count-1))
  const google=useGoogleCalendar(from,to)
  const [selected,inspect]=useState(null)
  const event=google.rows.find(t=>t.id===selected)
  const tasks=expand(records,plusDays(from,-1),to)
  const rows=project?projects:filter==='Meetings'?tasks.filter(t=>t.meeting):[...tasks,...google.rows]
  const missing=rows.filter(t=>!t.date)
  const days=Array.from({length:count},(_,i)=>{
    const day=shift(start,i),date=iso(day)
    const all=rows.filter(t=>t.date===date&&!t.time)
    const events=segments(rows,date,iso(shift(day,-1)))
    return {day,date,all,events}
  })
  const key=view+iso(start)
  const nowMinute=now.getHours()*60+now.getMinutes()
  function position(atCurrentTime=false){
    const box=scroll.current
    const selected=box.querySelector('[data-slot="'+iso(cursor)+'"]')
    if(selected)box.scrollLeft+=selected.getBoundingClientRect().left-box.getBoundingClientRect().left-(box.clientWidth-selected.clientWidth)/2
    if(month)return
    const earliest=Math.min(...days.flatMap(d=>d.events.map(e=>e.start)))
    const minute=atCurrentTime?nowMinute:Number.isFinite(earliest)?earliest:days.some(d=>d.date===iso(now))?nowMinute:480
    box.scrollTop=Math.max(0,(minute-60)/60*64-12)
  }
  const goToday=useRef(false)
  const cursorDate=iso(cursor)
  useLayoutEffect(()=>{
    position(goToday.current)
    goToday.current=false
  },[key,filter,cursorDate,google.rows.length>0])
  function jumpToToday(){
    goToday.current=cursorDate!==iso(now)
    move(null)
    if(!goToday.current)position(true)
  }

  function step(n){
    move(month?new Date(first.getFullYear(),first.getMonth()+n,1):shift(cursor,n*count))
  }
  function open(t){
    if(t.google)return inspect(t.id)
    edit(project?'Project':'Task',t)
  }
  function create(date,time='',duration=30){
    open(project?{date}:{date,time,duration,meeting:filter==='Meetings'})
  }
  function focusDay(day){move(day);setView('Day')}
  function begin(e,task,kind,offset=0){
    if(task?.google||e.button!==0||!e.isPrimary||project||e.target.closest('.event-tools'))return
    const col=e.currentTarget.closest('[data-slot]')
    const anchor=col?minuteAt(col,e.clientY):0
    drag.current={task,kind,x:e.clientX,y:e.clientY,anchor,offset,date:col?.dataset.slot,id:e.pointerId}
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function track(e){
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    if(!d.active&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return
    d.active=true
    const col=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot]')
    d.next=null
    if(col){
      const date=col.dataset.slot
      const delta=Math.round((e.clientY-d.y)/16)*15
      if(month)d.next={date}
      else if(d.kind==='new'){
        const point=clamp(d.anchor+delta,0,1440)
        d.next={date:d.date,time:clock(Math.min(d.anchor,point)),duration:Math.max(15,Math.abs(point-d.anchor))}
      }else if(d.kind==='resize'){
        const rect=col.getBoundingClientRect()
        const end=Math.round((e.clientY-rect.top)/rect.height*96)*15
        d.next={date:d.task.date,time:d.task.time,duration:clamp(end-d.offset,15,1440)}
      }else{
        const t=d.offset+delta
        d.next={date:iso(shift(local(date),Math.floor(t/1440))),time:clock((t+1440)%1440),duration:d.task.duration||30}
      }
    }
    draw(d.next?{...d.next,task:d.task}:null)
  }
  function finish(e){
    const d=drag.current
    drag.current=null
    draw(null)
    if(!d?.active||e.type==='pointercancel')return
    skipClick.current=true
    if(!d.next)return
    if(d.task)reschedule(d.task,d.next)
    else create(d.next.date,d.next.time,d.next.duration)
  }
  function tools(t){
    if(project||t.google)return null
    return <div className="event-tools">
      <button aria-label={(t.done?'Reopen ':'Complete ')+t.title} onClick={()=>toggle(t)}><Check/></button>
      <button aria-label={'Delete '+t.title} onClick={()=>requestDelete(t)}><Trash2/></button>
    </div>
  }
  function entry(t,segment){
    const text=(segment?labelTime(segment.start)+' ':'')+(t.title||t.name)
    return <article key={t.id} className={'agenda-entry '+(segment?'timed':'filled')+(t.done?' checked':'')}
      data-google={t.google} style={{'--event':eventColor(t),color:t.google&&!segment?googleInk(t.googleColor):undefined}}>
      <button title={t.google?text+' · Google Calendar':text} onClick={()=>open(t)} onPointerDown={month&&t.date?e=>begin(e,t,'move'):undefined}>
        {(t.seriesId||t.recurring)&&<Repeat2 aria-label="Repeats"/>}{text}
      </button>
      {tools(t)}
    </article>
  }
  function dayNumber({day,date},compact){
    return <button className={'day-number '+(date===iso(now)?'current':'')} aria-label={'Open '+date} onClick={()=>focusDay(day)}>
      {compact&&day.getDate()===1?day.toLocaleString('en-US',{month:'short'})+' ':''}{day.getDate()}
    </button>
  }
  const last=days.at(-1).day
  const title=week&&start.getMonth()!==last.getMonth()?monthLabel(start)+' – '+monthLabel(last):monthLabel(cursor)
  const zone=Intl.DateTimeFormat('en-IN',{timeZoneName:'short'}).formatToParts(now).find(p=>p.type==='timeZoneName')?.value
  return <div id="calendar" className="schedule">
    <div className="calendar-head">
      <h1>Calendar</h1>
      <div className="view-picker">{['Day','Week','Month'].map(v=>{
        const active=view===v
        return <Chip key={v} aria-pressed={active} onClick={()=>setView(v)}>
          {active&&<motion.span className="view-pill" aria-hidden="true"
            layoutId={reduce?undefined:'schedule-view-pill'}
            transition={reduce?{duration:0}:gentleSpring}/>}
          {v}
        </Chip>
      })}</div>
      <Button className="mint" onClick={()=>create(iso(cursor))}><Plus/>Create</Button>
    </div>
    <div className="schedule-options">
      <div className="schedule-bar">
        <Button className="today-btn" onClick={jumpToToday}>Today</Button>
        <Button aria-label="Previous" onClick={()=>step(-1)}><ChevronLeft/></Button>
        <Button aria-label="Next" onClick={()=>step(1)}><ChevronRight/></Button>
        <strong aria-live="polite">{title}</strong>
      </div>
      <select aria-label="Calendar filter" value={filter} onChange={e=>select(e.target.value)}>
        {['All tasks','Meetings','Projects'].map(v=><option key={v}>{v}</option>)}
      </select>
      {(!!missing.length||undated)&&<Button aria-pressed={undated} onClick={()=>show(!undated)}>No date ({missing.length})</Button>}
      <Button className="rescue-trigger schedule-rescue" onClick={rescue}><Zap/>Rescue My Day</Button>
      {undo&&<Button onClick={undo}>Undo plan</Button>}
      <CalendarConnection calendar={google} edit={edit}/>
    </div>
    {event&&<GoogleEvent event={event} close={()=>inspect(null)}/>}
    {undated&&<div className="unscheduled">{missing.length?missing.map(t=>entry(t)):'Everything is scheduled'}</div>}
    <motion.div key={key} ref={scroll} className={'agenda-scroll '+(month?'monthly':'hourly')}
      initial={reduce?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={spring}
      onPointerDownCapture={()=>{skipClick.current=false}} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish}
      onClickCapture={e=>{if(skipClick.current&&e.detail){e.stopPropagation();skipClick.current=false}}}>
      {month?<div className="month-table">
        {days.slice(0,7).map(d=><b key={d.date}>{dayLabel(d.day)}</b>)}
        {days.map(d=>{
          const items=[...d.events.map(s=>entry(s.task,s)),...d.all.map(t=>entry(t))]
          return <div key={d.date} data-slot={d.date} className={'cell '+(preview?.date===d.date?'drop-here':'')}
            onClick={e=>{if(e.target===e.currentTarget)create(d.date)}}>
            {dayNumber(d,true)}
            <button className="add-date" aria-label={'Add on '+d.date} onClick={()=>create(d.date)}><Plus/></button>
            {items.slice(0,3)}
            {items.length>3&&<button className="more-events" onClick={()=>focusDay(d.day)}>{items.length-3} more</button>}
          </div>
        })}
      </div>:<div className={'time-table '+(week?'week':'')} style={{'--days':count}}>
        <div className="date-strip">
          <small>{zone}</small>
          {days.map(d=><div key={d.date}><div className="day-stamp"><b>{dayLabel(d.day)}</b>{dayNumber(d,false)}</div>
            {d.all.map(t=>entry(t))}
          </div>)}
        </div>
        <div className="time-grid">
          <div className="hour-labels">{hours.slice(1).map(h=><span key={h} style={{top:percent(h*60)}}>{h%12||12} {h<12?'AM':'PM'}</span>)}</div>
          {days.map(d=><div key={d.date} className="slots" data-slot={d.date} onPointerDown={e=>{if(e.target===e.currentTarget)begin(e,null,'new')}}
            onClick={e=>{if(e.target===e.currentTarget)create(d.date,clock(minuteAt(e.currentTarget,e.clientY)))}}>
            {layout(d.events).map(({task:t,start,end,offset,lane,columns})=>{
              const text=labelTime(start)+' – '+labelTime(end)
              return <motion.article key={t.id} data-google={t.google} data-short={end-start<45} className={'event-block '+(t.done?'checked':'')}
                initial={false} animate={{top:percent(start),height:percent(end-start)}} transition={reduce?{duration:0}:spring}
                style={{'--event':eventColor(t),left:lane/columns*100+'%',width:'calc('+100/columns+'% - 4px)'}}>
                <button title={t.title+' · '+text+(t.google?' · Google Calendar':'')} onClick={()=>open(t)} onPointerDown={e=>begin(e,t,'move',offset)}>
                  <strong>{(t.seriesId||t.recurring)&&<Repeat2 aria-label="Repeats"/>}{t.title}</strong>
                  <span style={{flexBasis:end-start>=35?'100%':'auto'}}>{end-start<35?' · ':''}{week&&columns>1?labelTime(start):text}{t.google&&!week&&end-start>=45?' · Google Calendar':''}</span>
                </button>
                {tools(t)}
                {!t.google&&<div className="resize-event" title="Drag to adjust duration" onPointerDown={e=>begin(e,t,'resize',offset)}/>}
              </motion.article>
            })}
            {preview&&segments([preview],d.date,iso(shift(d.day,-1))).map(s=>
              <div key="preview" className="event-preview" style={{top:percent(s.start),height:percent(s.end-s.start),background:eventColor(preview.task||{})}}>
                {labelTime(s.start)} – {labelTime(s.end)}
              </div>)}
            {d.date===iso(now)&&<div className="now-line" style={{top:percent(nowMinute)}}/>}
          </div>)}
        </div>
      </div>}
    </motion.div>
  </div>
}
