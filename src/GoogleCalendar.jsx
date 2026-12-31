import React,{useEffect,useState} from 'react'
import {CalendarDays,CalendarCheck,RefreshCw,X,ArrowUpRight} from 'lucide-react'
import {useAccount} from './accountState'
import {call} from './Account'
import {Button,Modal} from './ui'
import {googleRows} from './googleEvents.mjs'
import {labelTime} from './schedule.mjs'
import {plusDays} from './repeat.mjs'
import {minutes} from './rescue.mjs'

const messages={
  conflict:'The event changed in Google Calendar. Reopen it to see the latest version.',
  readonly:'This calendar event is read-only.',
  range:'Check the title and times for this event.',
  retry:'Google Calendar sync is pending.',
  invalid:'The Google request expired. Start a new request here and finish in the same tab.',
  cancelled:'Calendar access was cancelled.',
  permissions:'Google didn’t grant all requested permissions. Try again and allow Calendar access.',
  mismatch:'Choose the same Google account you use for KramOS.',
  reconnect:'Google access expired. Reconnect to see your schedule.',
  disabled:'The Google Calendar service is not enabled yet.',
  unconfigured:'Calendar sync is not set up on this site.',
  unavailable:'Couldn’t refresh Google Calendar.',
  signin:'Sign in again to refresh Google Calendar.',
  pending:'Wait until your changes are synced before leaving KramOS.'
}

// Only the current signed-in user and range can supply events to this view.
// These rows are never part of a workspace, task mutation or local backup.
export function useGoogleCalendar(from,to){
  const {user,calendarSync}=useAccount()
  const enable=calendarSync.enable
  const account=user?.id
  const [result,set]=useState(null)
  const [version,change]=useState(0)
  const [loading,busy]=useState(false)
  const [disconnecting,removing]=useState(false)
  const current=result?.account===account&&result?.from===from&&result?.to===to?result:null
  const status=account?current?.status||'loading':'guest'
  useEffect(()=>{
    if(!account||disconnecting)return
    let stopped=false,pending=false,last=0
    async function read(){
      if(stopped||pending)return
      pending=true
      busy(true)
      try{
        const data=await call('calendar-read',{account,from,to})
        if(stopped)return
        const rows=data.status==='connected'?googleRows(data.events,from,to):[]
        if(data.twoWay||['connected','disconnected'].includes(data.status))enable(!!data.twoWay)
        if(data.status==='retry')retry=setTimeout(read,3000)
        set({account,from,to,status:data.status,zone:data.zone,rows,calendars:data.calendars,at:new Date()})
      }catch(e){
        if(!stopped)set({account,from,to,status:e.status===401?'signin':'unavailable'})
      }finally{
        last=Date.now()
        pending=false
        if(!stopped)busy(false)
      }
    }
    let retry
    const resume=()=>{if(!document.hidden&&Date.now()-last>1500)read()}
    read()
    const reload=()=>change(n=>n+1)
    window.addEventListener('google-events',reload)
    const interval=setInterval(resume,60000)
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('focus',resume)
    window.addEventListener('online',resume)
    return ()=>{
      stopped=true
      clearTimeout(retry)
      window.removeEventListener('google-events',reload)
      clearInterval(interval)
      document.removeEventListener('visibilitychange',resume)
      window.removeEventListener('focus',resume)
      window.removeEventListener('online',resume)
    }
  },[account,from,to,version,disconnecting,enable])
  async function disconnect(){
    removing(true)
    try{
      const data=await call('calendar-disconnect',{account})
      if(data.status!=='disconnected')throw Error()
      enable(false)
      set({account,from,to,status:data.status})
      return data.revokeFailed?'Removed from KramOS. Revoke access in your Google Account too.':''
    }finally{removing(false)}
  }
  return {status,zone:current?.zone,rows:current?.rows||[],calendars:current?.calendars,at:current?.at,
    error:messages[status],loading:!!account&&(loading||status==='loading'),
    refresh:()=>{calendarSync.refresh();change(n=>n+1)},disconnecting,disconnect}
}

export function CalendarConnection({calendar,edit}){
  const {user,sync,calendarSync}=useAccount()
  const {enabled,result}=calendarSync
  const conflict=enabled&&result.conflict
  const syncError=enabled&&(conflict?'A task changed in both calendars.':result.blocked?
    'A linked event needs review in Google Calendar.':result.status&&result.status!=='connected'?
      messages[result.status]||'Google Calendar sync is pending.':'')
  const [returned]=useState(()=>new URLSearchParams(location.search).get('calendar'))
  const [open,show]=useState(()=>!!user&&!!returned)
  const [starting,start]=useState(false)
  const [notice,inform]=useState(()=>Object.hasOwn(messages,returned)?messages[returned]:'')
  const {status,loading,refresh,error,at,calendars,disconnect,disconnecting}=calendar
  const connected=status==='connected'
  const reconnect=status==='reconnect'||(enabled&&result.status==='reconnect')
  const canConnect=connected||reconnect||status==='disconnected'
  const manage=connected||reconnect||['unavailable','disabled','retry'].includes(status)
  const mode=enabled?(syncError?'Needs attention':result.busy||result.more?'Syncing…':'Two-way'):'Read-only'
  useEffect(()=>{
    if(!open&&sync?.deferred)sync.flush()
  },[open,sync])
  useEffect(()=>{
    // Returning via the browser Back button can restore the pre-redirect
    // screen, including its disabled "Opening Google" button.
    const resume=e=>{if(e.persisted)start(false)}
    window.addEventListener('pageshow',resume)
    const url=new URL(location.href)
    if(url.searchParams.has('calendar')){
      url.searchParams.delete('calendar')
      history.replaceState(history.state,'',url)
    }
    return ()=>window.removeEventListener('pageshow',resume)
  },[])
  async function connect(twoWay=enabled){
    if(!user||status==='signin')return edit('Account')
    if(sync?.dirty)return inform(messages.pending)
    start(true)
    inform('')
    try{
      const data=await call('calendar-start',{account:user.id,twoWay,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone})
      if(!data.url||new URL(data.url).origin!=='https://accounts.google.com')throw Error()
      if(sync?.dirty){start(false);inform(messages.pending);return}
      location.assign(data.url)
    }catch{start(false);inform('Couldn’t open Google. Please try again.')}
  }
  async function remove(){
    try{inform(await disconnect())}
    catch{inform('Couldn’t disconnect. Please try again.')}
    show(false)
  }
  return <>
    <div className="calendar-source">
      <Button className={connected&&enabled&&!syncError?'linked':''} disabled={starting||status==='loading'||disconnecting}
        aria-label={manage?'Google Calendar':undefined} title={connected?'Google Calendar · '+mode:undefined}
        onClick={manage||status==='disconnected'?()=>show(true):()=>connect()}>
        {connected&&enabled&&!syncError?<CalendarCheck/>:<CalendarDays/>}
        {starting?'Opening Google…':manage||loading?'Google Calendar':'Connect Google Calendar'}
        {connected&&!starting&&<span>· {mode}</span>}
      </Button>
      {manage&&<Button aria-label="Refresh Google Calendar" title="Refresh Google Calendar"
        disabled={loading||disconnecting} onClick={()=>{inform('');refresh()}}><RefreshCw/></Button>}
    </div>
    {syncError&&!error&&<div className="calendar-message" role="status">{syncError}
      <Button onClick={()=>show(true)}>Review</Button></div>}
    {(notice||error)&&<div className="calendar-message" role="status">{notice||error}
      {reconnect&&<Button disabled={starting} onClick={()=>show(true)}>Reconnect</Button>}
      {notice&&<Button aria-label="Dismiss calendar message" onClick={()=>inform('')}><X/></Button>}
    </div>}
    {open&&<Modal className="google-details" aria-label="Google Calendar connection" close={()=>show(false)}>
      <Button className="close" aria-label="Close" onClick={()=>show(false)}><X/></Button>
      <h3>Google Calendar</h3>
      {notice&&<p role="status">{notice}</p>}
      {connected&&<p>{calendars} visible calendar{calendars===1?'':'s'} · Read at {at.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</p>}
      {status==='loading'&&<p role="status">Checking Calendar access…</p>}
      {error&&error!==notice&&<p role="status">{error}</p>}
      {canConnect&&(enabled&&!reconnect?<><p><strong>Two-way sync</strong> · Primary calendar{calendar.zone?' · '+calendar.zone:''}</p>
          {result.status==='connected'&&!result.busy&&!result.more&&!syncError&&<p role="status">
            {result.linked===1?'1 linked event':(result.linked??0)+' linked events'} · Checked at {result.checkedAt.toLocaleTimeString()}
          </p>}
          <p>New and edited tasks sync after saving. Changes from Google refresh every minute while KramOS is open. Events with guests and other calendars stay read-only.</p>
          {conflict&&<div className="google-conflict">
            <p>Both versions changed. Choose which to keep.</p>
            <p>KramOS · {conflict.local??'Removed'}<br/>Google · {conflict.google??'Deleted'}</p>
            <div className="actions">
              <Button disabled={result.busy||sync.dirty} onClick={()=>calendarSync.refresh({token:conflict.token,keep:'local'})}>
                {conflict.local==null?'Delete Google event':'Keep KramOS'}</Button>
              <Button disabled={result.busy||sync.dirty} onClick={()=>calendarSync.refresh({token:conflict.token,keep:'google'})}>
                {conflict.google==null?'Delete task':conflict.local==null?'Leave in Google':'Keep Google'}</Button>
            </div>
          </div>}
          {!conflict&&syncError&&<p role="status">{syncError}</p>}
          <Button className="mint" disabled={result.busy||sync.dirty} onClick={refresh}>{result.busy?'Syncing…':'Sync now'}</Button>
        </>:<>
          {connected&&!reconnect&&<p>Read-only · Your Google events appear in KramOS.</p>}
          <p>Turn on two-way sync to send new or edited dated tasks to your primary calendar. Deleting a linked task deletes its Google event too.</p>
          <p>Existing tasks stay in KramOS until you change their title, color or schedule. Notes and journals stay private.</p>
          <p>Finish verification and approve Calendar access in the same tab within 10 minutes. Check for “Two-way” when you return.</p>
          <Button className="mint" disabled={starting} onClick={()=>connect(true)}>{starting?'Opening Google…':enabled?'Reconnect two-way sync':'Enable two-way sync'}</Button>
          {!enabled&&(!connected||reconnect)&&<Button disabled={starting} onClick={()=>connect(false)}>Connect read-only</Button>}
        </>)}
      {manage&&<p>Disconnecting removes Google events from KramOS on all devices. Your tasks and Google calendars stay intact.</p>}
      <div className="actions">
        {manage&&<Button className="danger" disabled={starting||disconnecting} onClick={remove}>{disconnecting?'Disconnecting…':'Disconnect'}</Button>}
        <Button onClick={()=>show(false)}>Close</Button>
      </div>
    </Modal>}
  </>
}

function GoogleEditor({event,close}){
  const {user}=useAccount()
  const [original]=useState(event)
  const {remote,title,recurring}=original
  const {id,etag,allDay}=remote
  const [busy,saving]=useState(false)
  const [error,warn]=useState('')
  const [confirming,confirm]=useState(false)
  const local=s=>{
    if(allDay)return s
    const d=new Date(s)
    return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
  }
  async function save(e){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    const changes={account:user.id,id,etag,operation:confirming?'delete':'edit'}
    if(!confirming){
      const start=form.get('start'),end=form.get('end')
      changes.title=form.get('title').trim()
      if(!changes.title)return warn('Add a title.')
      changes.start=allDay?start:new Date(start).toISOString()
      changes.end=allDay?plusDays(end,1):new Date(end).toISOString()
      if(changes.end<=changes.start)return warn('Choose an end after the start.')
    }
    saving(true)
    warn('')
    try{
      const {status}=await call('calendar-change',changes)
      if(status!=='connected'){
        if(status==='conflict')window.dispatchEvent(new Event('google-events'))
        return warn(messages[status]||messages.unavailable)
      }
      window.dispatchEvent(new Event('google-events'))
      close()
    }catch{warn('Couldn’t confirm this change. Refresh your calendar before retrying.')}
    finally{saving(false)}
  }
  return <form className="google-edit" onSubmit={save}>
    <h3>{confirming?'Delete from Google Calendar?':'Edit Google event'}</h3>
    {confirming&&<p>Delete “{title}”{recurring?' for this occurrence only':''}?</p>}
    <fieldset disabled={confirming||busy} hidden={confirming}>
      <label>Title<input name="title" required maxLength={1024} defaultValue={title}/></label>
      <label>Starts<input name="start" type={allDay?'date':'datetime-local'} required defaultValue={local(remote.start)}/></label>
      <label>Ends<input name="end" type={allDay?'date':'datetime-local'} required defaultValue={allDay?plusDays(remote.end,-1):local(remote.end)}/></label>
    </fieldset>
    {recurring&&!confirming&&<p>Changes apply to this occurrence only.</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="actions">
      <Button type="button" disabled={busy} className={confirming?'':'danger'} onClick={()=>{warn('');confirm(!confirming)}}>{confirming?'Cancel':'Delete'}</Button>
      <Button type="submit" disabled={busy} className={confirming?'danger':'mint'}>{busy?'Saving…':confirming?'Confirm delete':'Save changes'}</Button>
    </div>
  </form>
}

export function GoogleEvent({event,close}){
  const start=event.time?minutes(event.time):0
  const date=new Date(event.date+'T12:00:00').toLocaleDateString(undefined,{dateStyle:'full'})
  return <Modal className="google-details" aria-label="Google Calendar event" close={close}>
    <Button className="close" aria-label="Close" onClick={close}><X/></Button>
    {event.remote?<GoogleEditor event={event} close={close}/>:<>
    <h3>{event.title}</h3>
    <p>{date}<br/>{event.time?labelTime(start)+' – '+labelTime(start+event.duration):'All day'} · {event.busy?'Busy':'Free'}{event.recurring?' · Repeats':''}</p>
    <p>{event.calendar} · Read-only</p></>}
    {event.link&&<a href={event.link} target="_blank" rel="noreferrer">Open in Google Calendar <ArrowUpRight/></a>}
  </Modal>
}
