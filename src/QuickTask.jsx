import {Button,Chip} from './ui'
import React,{useState} from 'react'
import {CalendarDays, Clock3, Timer, Flag, ChevronDown, Video, Folder, CornerDownLeft, Trash2} from 'lucide-react'
import {TaskFields} from './Mission.jsx'
import {iso,shift} from './Calendar'
import {parseTask} from './quick.mjs'
import {deadlineTime} from './rescue.mjs'
import {colors,eventColor} from './schedule.mjs'
import {Repeat2} from 'lucide-react'
import {dayNames,firstDate,repeatLabel} from './repeat.mjs'

function displayTime(time){
  const [hour,min]=time.split(':').map(Number)
  return (hour%12||12)+(min?':'+String(min).padStart(2,'0'):'')+(hour>=12?' pm':' am')
}

export default function QuickTask({item,series,editSeries,projects,tasks,items,setItems,now,remove,targetOptions=[]}){
  const editing=item.id!=null
  const [raw,type]=useState(item.title||'')
  const [literal,keep]=useState(false)
  const [manual,setManual]=useState({})
  const [panel,open]=useState('')
  const [meeting,setMeeting]=useState(!!item.meeting)
  const [fixed,lock]=useState(!!item.fixed)
  const [chosenPriority,setPriority]=useState(null)
  const [color,paint]=useState(item.color||'')
  const [days,repeat]=useState(item.repeat||[])
  const [until,end]=useState(item.until||'')
  const [project,chooseProject]=useState(String(item.project??''))
  const parsed=editing||literal?{title:raw.trim()}:parseTask(raw)
  const priority=chosenPriority??parsed.priority??item.priority??'P2'
  const today=iso(now), tomorrow=iso(shift(now,1))
  const links=targetOptions.filter(o=>(o.mode==='tasks'||o.linkedOnly)&&
    (o.end>=today||item.targetLinks?.includes(o.key)))
  const date=manual.date??(parsed.day==='tomorrow'?tomorrow:parsed.day?today:item.date??(editing?'':today))
  const nextQuarter=Math.min(1439,Math.ceil((now.getHours()*60+now.getMinutes()+1)/15)*15)
  const suggestion=date&&date!==today?'09:00':[Math.floor(nextQuarter/60),nextQuarter%60].map(n=>String(n).padStart(2,'0')).join(':')
  // Suggest a time when first selecting a meeting. An explicitly cleared
  // time must not silently turn into a different booking.
  const time=manual.time??(parsed.time||item.time||((meeting||fixed)?suggestion:''))
  const scheduled=date||(time||days.length?today:'')
  const first=firstDate(scheduled,days)
  const emptyRange=first&&until&&first>until
  const duration=manual.duration??parsed.duration??item.duration??30
  const dayName=!scheduled?'No date':scheduled===today?'Today':scheduled===tomorrow?'Tomorrow':
    new Date(scheduled+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric',...(scheduled.slice(0,4)!==today.slice(0,4)?{year:'numeric'}:{})})
  const needsTime=(meeting||fixed)&&!time
  const invalid=duration<1||duration>1440||!Number.isInteger(Number(duration))
  function set(values){setManual({...manual,...values})}
  function chip(key,Icon,text){
    return <Chip aria-expanded={panel===key} onClick={()=>open(panel===key?'':key)}>
      <Icon/>{text}</Chip>
  }
  function option(label,active,change){
    return <Chip key={label} aria-pressed={active} onClick={()=>{change();open('')}}>{label}</Chip>
  }
  return <div className="composer">
    <input className="quick-title" name="title" aria-label="Task title" autoFocus required autoComplete="off"
      placeholder={meeting?'Meeting name':'What needs doing?'} value={raw} onChange={e=>type(e.target.value)}/>
    {!editing&&<div className="example">
      {literal?<Button type="button" onClick={()=>keep(false)}>Read dates and times again</Button>
        :parsed.title!==raw.trim()?<><span>Task · {parsed.title}</span><Button type="button" onClick={()=>keep(true)}>Keep full title</Button></>
        :<span>Try “Read tomorrow at 6pm for 45m !1” for high priority</span>}
    </div>}
    <input type="hidden" name="savedTitle" value={parsed.title}/>
    <input type="hidden" name="date" value={scheduled}/>
    <input type="hidden" name="time" value={time}/>
    <input type="hidden" name="duration" value={duration}/>
    <input type="hidden" name="priority" value={priority}/>
    <input type="hidden" name="color" value={color}/>
    {days.map(day=><input type="hidden" key={day} name="repeatDay" value={day}/>)}
    {days.length>0&&<input type="hidden" name="until" value={until}/>}
    <div className="chips">
      {chip('day',CalendarDays,dayName)}
      {chip('time',Clock3,time?displayTime(time):'Add time')}
      {chip('duration',Timer,duration+' min')}
      {chip('repeat',Repeat2,repeatLabel(series?.repeat||days))}
      {chip('priority',Flag,{P1:'High',P2:'Normal',P3:'Low'}[priority])}
      <Chip aria-label="Event color" aria-expanded={panel==='color'} onClick={()=>open(panel==='color'?'':'color')}>
        <i className="swatch" style={{background:eventColor({color,meeting})}}/>
      </Chip>
      {!!projects.length&&<label className="project-choice"><Folder/><select aria-label="Project" name="project" value={project} onChange={e=>chooseProject(e.target.value)}>
        <option value="">No project</option>
        {projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>}
    </div>
    {panel&&<div className="choices" key={panel}>
      {panel==='repeat'&&(series?<div className="repeat-panel">
        <span>Changes apply to this occurrence only.</span>
        <Chip onClick={editSeries}>Edit series</Chip>
      </div>:<div className="repeat-panel">
        <div>
          <Chip aria-pressed={!days.length} onClick={()=>{repeat([]);end('')}}>Doesn’t repeat</Chip>
          <Chip aria-pressed={days.length===7} onClick={()=>repeat([0,1,2,3,4,5,6])}>Daily</Chip>
          <Chip aria-pressed={days.join()==='1,2,3,4,5'} onClick={()=>repeat([1,2,3,4,5])}>Weekdays</Chip>
        </div>
        <div role="group" aria-label="Repeat on">
          {dayNames.map((name,n)=><Chip key={name} title={name} aria-label={name} aria-pressed={days.includes(n)}
            onClick={()=>repeat(days.includes(n)?days.filter(d=>d!==n):[...days,n].sort())}>{name.slice(0,2)}</Chip>)}
        </div>
        {days.length>0&&<>
          <span>Starts {new Date(first+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</span>
          <label>Ends {until?'':'(optional)'}<input type="date" aria-label="Repeat until" value={until} onChange={e=>end(e.target.value)}/>
            {until&&<Chip onClick={()=>end('')}>Clear</Chip>}</label>
        </>}
      </div>)}
      {panel==='color'&&Object.entries(colors).map(([name,hex])=>
        <Chip key={name} aria-label={name} title={name} aria-pressed={color===name} onClick={()=>{paint(name);open('')}}>
          <i className="swatch" style={{background:hex}}/>
        </Chip>)}
      {panel==='day'&&<>
        {option('Today',scheduled===today,()=>set({date:today}))}
        {option('Tomorrow',scheduled===tomorrow,()=>set({date:tomorrow}))}
        {!fixed&&!meeting&&!days.length&&option('No date',!scheduled,()=>set({date:'',time:''}))}
        <input aria-label="Pick date" type="date" value={scheduled} onChange={e=>{
          const date=e.target.value
          if(date)set({date})
          else if(!fixed&&!meeting&&!days.length)set({date:'',time:''})
        }}/>
      </>}
      {panel==='time'&&<>
        {['09:00','14:00','18:00','21:00'].map(t=>option(displayTime(t),time===t,()=>set({time:t})))}
        {option('Clear',!time,()=>set({time:''}))}
        <input aria-label="Pick time" type="time" value={time} onChange={e=>set({time:e.target.value})}/>
      </>}
      {panel==='duration'&&<>
        {[15,30,45,60,90].map(n=>option(n+' min',Number(duration)===n,()=>set({duration:n})))}
        <input aria-label="Custom minutes" type="number" value={duration} min="1" max="1440" onChange={e=>set({duration:e.target.value})}/>
      </>}
      {panel==='priority'&&['High','Normal','Low'].map((name,i)=>option(name,priority==='P'+(i+1),()=>setPriority('P'+(i+1))))}
    </div>}
    {!!links.length&&<details className="task-targets">
      <summary>Challenge targets</summary>
      {links.map(o=><label key={o.key}>
        <input type="checkbox" name="targetLinks" value={o.key} defaultChecked={item.targetLinks?.includes(o.key)}/>
        <span>{o.label}<small>{o.mode==='tasks'?'+1 when completed':'Focus '+o.mode+' on this task'}</small></span>
      </label>)}
    </details>}
    <div className="extras">
      <Button type="button" aria-pressed={meeting} onClick={()=>{setMeeting(!meeting);open(!meeting&&!time?'time':'')}}><Video/>Meeting</Button>
      {meeting&&<input type="hidden" name="meeting" value="on"/>}
      <Button type="button" aria-expanded={panel==='details'} onClick={()=>open(panel==='details'?'':'details')}>More options <ChevronDown/></Button>
    </div>
    <div className="advanced" hidden={panel!=='details'} onInvalid={()=>open('details')}>
      <TaskFields item={item} tasks={tasks} items={items} onChange={setItems}/>
      <label>Deadline<input type="datetime-local" name="deadline" defaultValue={deadlineTime(item)}/></label>
      <label><input type="checkbox" name="fixed" checked={fixed} onChange={e=>lock(e.target.checked)}/> Keep time fixed</label>
      <label><input type="checkbox" name="split" defaultChecked={item.split}/> Allow splitting across days</label>
    </div>
    {needsTime&&<p role="alert">Choose a start time for this {meeting?'meeting':'fixed task'}.</p>}
    {invalid&&<p role="alert">Choose between 1 and 1,440 whole minutes.</p>}
    {emptyRange&&<p role="alert">Choose an end date on or after {first}.</p>}
    {series&&panel!=='repeat'&&<div className="repeat-scope">This occurrence only <Chip onClick={editSeries}>Edit series</Chip></div>}
    {item.repeat&&<p className="repeat-note">Editing the whole series. Individually changed dates stay as saved.</p>}
    <div className="editor-actions">
      {editing?<Button type="button" className="danger" onClick={remove}><Trash2/>Delete</Button>:<span>Enter to save</span>}
      <Button type="submit" className="new" disabled={invalid||needsTime||!!emptyRange||!parsed.title}>{editing?'Save changes':meeting?'Add meeting':'Add task'}<CornerDownLeft/></Button>
    </div>
  </div>
}
