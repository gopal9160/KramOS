import React,{useRef,useState,useLayoutEffect} from 'react'
import {Feather,Search,ChevronLeft,ChevronRight,Trash2,CheckCheck,Plus,Bookmark,RotateCcw} from 'lucide-react'
import {Button,Chip} from './ui'
import {useReducedMotion} from 'framer-motion'
import {journalDate,monthDays,streak} from './journalDates.mjs'
import './journal.css'
import {useAccount} from './accountState'

const names={day:'Daily',week:'Weekly',month:'Monthly',quarter:'Quarterly',year:'Yearly'}
const prompts={
  day:['What moved forward today?','What got in the way?','Where will I start tomorrow?'],
  week:['What mattered most this week?','What drained my time?','What will I protect next week?'],
  month:['What changed this month?','What did I learn?','What deserves more time?'],
  quarter:['Which goal progressed most?','What should I stop doing?','What comes next?'],
  year:['What am I proud of this year?','What surprised me?','What will I carry forward?']
}
function dateText(date){
  return date?new Date(date+'T12:00:00').toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'}):'Undated'
}
export function entryTitle(entry){
  if(entry.title?.trim())return entry.title.trim()
  return (names[entry.period]||'Journal')+' reflection'
}
export function todaysEntry(entries,drafts,today){
  const byId=new Map([...entries,...drafts].map(j=>[j.id,j]))
  return [...byId.values()].filter(j=>j.date===today&&j.period==='day')
    .sort((a,b)=>(b.updated||0)-(a.updated||0))[0]
}
function DateFields({date,onChange}){
  const [year,month,day]=date.split('-').map(Number)
  const range=n=>Array.from({length:n},(_,i)=>i+1)
  const end=Math.max(year,new Date().getFullYear()+10)
  return <div className="journal-date" role="group" aria-label="Entry date">
    <select aria-label="Day" value={day} onChange={e=>onChange(journalDate(+e.target.value,month,year))}>
      {range(monthDays(year,month)).map(n=><option value={n} key={n}>{String(n).padStart(2,'0')}</option>)}
    </select> /
    <select aria-label="Month" value={month} onChange={e=>onChange(journalDate(day,+e.target.value,year))}>
      {range(12).map(n=><option key={n} value={n}>{new Date(2020,n-1,1).toLocaleString('en-US',{month:'long'})}</option>)}
    </select> /
    <select aria-label="Year" value={year} onChange={e=>onChange(journalDate(day,month,+e.target.value))}>
      {range(end-Math.min(year,1900)+1).map(n=><option key={n}>{end-n+1}</option>)}
    </select>
  </div>
}

// Measure the actual trigger and destination so the fold follows the grid at any width.
function fold(sheet,target,closing){
  const box=sheet.getBoundingClientRect()
  const dest=target.getBoundingClientRect()
  const x=dest.left-box.left,y=dest.top-box.top
  return sheet.animate([
    {transform:'translate('+x+'px,'+y+'px) scale('+(dest.width/box.width)+','+(dest.height/box.height)+')',backgroundColor:closing?'#202636':'#7aa2f7',borderRadius:'24px'},
    {transform:'translate('+x*.28+'px,'+y*.18+'px) perspective(1300px) rotateY(-12deg) scale(.78,.87)',offset:.54},
    {transform:'none',backgroundColor:'#18181c',borderRadius:'16px'}
  ],{duration:420,direction:closing?'reverse':'normal',easing:closing?'cubic-bezier(.5,0,.7,1)':'cubic-bezier(.2,.72,.25,1)',fill:'both'})
}

export function Journal({entries,drafts,today,tasks,onWriting,save,remove}){
  const [query,search]=useState('')
  const [period,filter]=useState('')
  const [marked,star]=useState(false)
  const [open,setOpen]=useState(null)
  const [closing,finish]=useState(false)
  const [confirming,confirm]=useState(false)
  const [direction,turn]=useState(0)
  const [failed,fail]=useState(false)
  const [order,sequence]=useState([])
  const button=useRef(null),sheet=useRef(null),cards=useRef(new Map()),source=useRef(null)
  const reduce=useReducedMotion()
  const byId=new Map(entries.map(j=>[j.id,j]))
  const pending=new Set(drafts.map(j=>j.id))
  drafts.forEach(j=>byId.set(j.id,j))
  const all=[...byId.values()].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updated||0)-(a.updated||0))
  const matches=all.filter(j=>(!period||j.period===period)&&(!marked||j.bookmarked)&&
    [j.title,j.body,j.date,dateText(j.date)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const count=streak(all,today)
  const index=order.indexOf(open?.id)
  const existing=byId.has(open?.id)
  function begin(item,trigger){
    const next=item??{id:crypto.randomUUID(),date:today,period:period||'day',cover:entries.length%3}
    sequence(item?matches.map(j=>j.id):[next.id,...matches.map(j=>j.id)])
    source.current=trigger
    turn(0)
    setOpen(next)
    onWriting(true)
  }
  function close(deleting=false,commit=false){
    if(closing)return
    try{
      if(deleting)remove(open.id)
      else if(commit&&pending.has(open.id)&&(open.title?.trim()||open.body?.trim())){
        save({...open,date:open.date||today,updated:Date.now()})
      }
    }catch{
      fail(true)
      return
    }
    if(!matches.some(j=>j.id===open.id)){search('');filter('');star(false)}
    confirm(false)
    finish(true)
  }
  function flip(step){
    const next=byId.get(order[index+step])
    if(!next)return
    turn(step)
    confirm(false)
    setOpen(next)
  }
  useLayoutEffect(()=>{
    if(!open)return
    const page=sheet.current
    const dest=closing?cards.current.get(open.id)||button.current:source.current
    const focus=()=>{
      if(closing){
        setOpen(null)
        finish(false)
        onWriting(false)
        requestAnimationFrame(()=>dest?.focus({preventScroll:true}))
      }else page.querySelector('textarea')?.focus({preventScroll:true})
    }
    const turning=direction&&!closing
    if(reduce){focus();return}
    const animation=turning?page.animate([
      {opacity:.25,transform:'perspective(1100px) rotateY('+direction*13+'deg) translateX('+direction*14+'px)'},
      {opacity:1,transform:'none'}
    ],{duration:340,easing:'ease-out'}):fold(page,dest,closing)
    animation.onfinish=focus
    return ()=>animation.cancel()
  },[open,closing,reduce,direction,onWriting])
  return <div className={'journal-home'+(open?' composing':'')+(closing?' finishing':'')}>
    <div className="day-head"><h1>Journal</h1>
      {count>0&&<small className="writing-streak"><Feather/>{count} {count===1?'day':'days'} in a row</small>}
      <Button ref={button} className="mint journal-new" disabled={!!open} onClick={e=>begin(null,e.currentTarget)}><Plus/>New Journal</Button>
      {open&&<Button className="mint journal-done" disabled={failed||closing} onClick={()=>close(false,true)}><CheckCheck/>Done</Button>}
    </div>
    <div className="journal-stage">
      <div className="journal-shelf" inert={!!open}>
        <div className="archive-tools">
          <label><Search/><input type="search" placeholder="Search your writing" aria-label="Search journal" value={query} onChange={e=>search(e.target.value)}/></label>
          <select aria-label="Entry type" value={period} onChange={e=>filter(e.target.value)}>
            <option value="">All entries</option>
            {Object.entries(names).map(([k,name])=><option key={k} value={k}>{name}</option>)}
          </select>
          <Chip aria-pressed={marked} aria-label="Bookmarked entries" title="Bookmarked entries" onClick={()=>star(!marked)}><Bookmark/></Chip>
        </div>
        {!matches.length&&<p className="archive-empty">{all.length?'No entries match these filters.':'Start with one sentence about today. Your entries will appear here.'}</p>}
        <div className="journal-cards">
          {matches.map(j=><Button key={j.id} ref={node=>{if(node)cards.current.set(j.id,node);else cards.current.delete(j.id)}}
            className={'archive-card'+(closing&&open?.id===j.id?' returned':'')} onClick={e=>begin(j,e.currentTarget)}>
            <span className={'cover art'+(j.cover??0)}/>
            <span className="entry-brief">
              <small>{dateText(j.date)} · {names[j.period]} {pending.has(j.id)&&<em>Draft</em>}{j.bookmarked&&<Bookmark/>}</small>
              <strong>{entryTitle(j)}</strong>
              <span>{j.body?.trim().split('\n')[0]||'Open entry'}</span>
            </span>
          </Button>)}
        </div>
      </div>
      {open&&<div className="notebook" ref={sheet} inert={closing} onKeyDown={e=>{
        if(e.key==='Escape'){if(confirming)confirm(false);else if(!failed)close()}
      }}>
        <div className="page-controls">
          <Chip aria-label="Newer entry" disabled={failed||!byId.has(order[index-1])} onClick={()=>flip(-1)}><ChevronLeft/></Chip>
          <Chip aria-label="Older entry" disabled={failed||!byId.has(order[index+1])} onClick={()=>flip(1)}><ChevronRight/></Chip>
          {existing&&<Chip className="delete-entry" aria-label="Delete entry" onClick={()=>confirm(true)}><Trash2/></Chip>}
        </div>
        {confirming&&<div className="delete-check">Delete this entry?
          <Chip onClick={()=>confirm(false)}>Cancel</Chip><Chip onClick={()=>close(true)}>Confirm delete</Chip>
        </div>}
        {failed&&<p role="alert">This change could not be saved. Keep a copy of your writing before leaving.</p>}
        <JournalEditor key={open.id} item={open} tasks={tasks} inline today={today}
          saveDraft={next=>{save(next);fail(false)}} onError={()=>fail(true)} saveEntry={()=>close(false,true)}/>
      </div>}
    </div>
  </div>
}

export function JournalEditor({item,original,draft,saveDraft,saveEntry,discard,remove,tasks,hidden,inline=false,today,onError}){
  const {user,status}=useAccount()
  const [entry,set]=useState(()=>({...item,date:item.date||today,period:item.period||'day'}))
  const [saved,mark]=useState(false)
  const written=useRef(!!(item.title||item.body))
  const [error,report]=useState('')
  const [guide,show]=useState(false)
  const body=useRef(null)
  const words=entry.body?.match(/\S+/g)?.length||0
  const wins=tasks.filter(t=>t.done&&t.completedOn===entry.date)
  const update=change=>{
    const next={...entry,...change,updated:Date.now()}
    set(next)
    if(inline&&!written.current&&!next.title?.trim()&&!next.body?.trim())return
    try{
      saveDraft(next)
      written.current=true
      mark(true)
      report('')
    }catch{onError?.();report('Draft could not be saved. Copy your writing before closing.')}
  }
  function append(text){
    update({body:(entry.body?.trimEnd()?entry.body.trimEnd()+'\n\n':'')+text+'\n'})
    requestAnimationFrame(()=>{
      const el=body.current
      if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length);el.scrollTop=el.scrollHeight}
    })
  }
  function submit(e){
    e.preventDefault()
    if(inline){if(!error)saveEntry();return}
    if(!entry.title?.trim()&&!words)return
    try{saveEntry({...entry,title:entryTitle(entry),updated:Date.now()})}
    catch{report('Entry could not be saved. Copy your writing before closing.')}
  }
  return <form className="journal-form" hidden={hidden} onSubmit={submit} onKeyDown={e=>{
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();e.currentTarget.requestSubmit()}
  }}>
    <div className="writing-meta">
      {inline?<DateFields date={entry.date||today} onChange={date=>update({date})}/>:<input type="date" aria-label="Entry date" value={entry.date||''} onChange={e=>update({date:e.target.value})}/>}
      <select aria-label="Journal period" value={entry.period} onChange={e=>update({period:e.target.value})}>
        {Object.entries(names).map(([k,name])=><option key={k} value={k}>{name}</option>)}
      </select>
      <Chip aria-pressed={!!entry.bookmarked} aria-label="Bookmark entry" title="Bookmark entry" onClick={()=>update({bookmarked:!entry.bookmarked})}><Bookmark/></Chip>
    </div>
    <input className="writing-title" aria-label="Entry title" placeholder="Title (optional)" value={entry.title||''} onChange={e=>update({title:e.target.value})}/>
    <div className="writing-tools">
      <Chip aria-expanded={guide} onClick={()=>show(!guide)}><Feather/>Prompts</Chip>
      {entry.period==='day'&&wins.length>0&&<Chip onClick={()=>append('Completed\n'+wins.map(t=>'• '+t.title).join('\n'))}><CheckCheck/>Add completed tasks ({wins.length})</Chip>}
    </div>
    {guide&&<div className="writing-prompts">{prompts[entry.period].map(text=><Chip key={text} onClick={()=>{append(text);show(false)}}><Plus/>{text}</Chip>)}</div>}
    <textarea ref={body} data-writing autoFocus={!inline} aria-label="Journal entry" placeholder={prompts[entry.period][0]} value={entry.body||''} onChange={e=>update({body:e.target.value})}/>
    {error&&!inline&&<p role="alert">{error}</p>}
    <div className="writing-status"><span>{words} {words===1?'word':'words'}</span><span role="status">{error?'':user?status:inline?(saved?'Saved':''):draft?'Draft saved in this browser':''}</span></div>
    {!inline&&<div className="editor-actions">
      {original&&<Button type="button" className="danger" onClick={remove}><Trash2/>Delete</Button>}
      {draft&&<Chip onClick={discard}><RotateCcw/>Discard draft</Chip>}
      <Button type="submit" className="mint new" disabled={!entry.title?.trim()&&!words}>Save entry</Button>
    </div>}
  </form>
}
