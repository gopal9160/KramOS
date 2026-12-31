import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {googleCalendar} from '../server/calendar.mjs'
import {initialMirror,reconcile} from '../server/calendarSync.mjs'
import {database} from '../server/workspaces.mjs'
import {MemoryStore,snapshot} from './cloudData.mjs'

const task={id:'abc',title:'Planning',date:'2026-06-08',time:'09:00',duration:45,color:'Mint',
  priority:'P1',subtasks:[{id:'s',title:'Private details'}]}
const user={id:'owner',email:'owner@example.test'}
const origin='https://example.test'
const initial=()=>snapshot(new MemoryStore())

test('Opt-in, retries, Google CRUD, conflicts, reconnection and safeguards use a private per-owner mirror',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  const query=async(q,args)=>(await db.query(q,args)).rows
  const workspace=database(query)
  const load=()=>workspace(user.id,-1)
  async function save(tasks){
    const {revision,data}=await load()
    assert((await workspace(user.id,revision,{...data,tasks})).saved)
  }
  const events=new Map(),writes=[]
  let tokenScope='',lost=false,stale=false
  const fetcher=async(url,{method='GET',body,headers})=>{
    if(url.endsWith('/token'))return Response.json({access_token:'access',refresh_token:'refresh',scope:tokenScope,expires_in:3600})
    if(url.endsWith('/userinfo'))return Response.json({email:user.email,email_verified:true})
    if(url.endsWith('/revoke'))return Response.json({})
    assert.equal(headers.Authorization,'Bearer access')
    const {pathname,searchParams:p}=new URL(url)
    if(pathname.endsWith('calendarList'))return Response.json({items:[{id:'primary',primary:true}]})
    assert(pathname.startsWith('/calendar/v3/calendars/primary/events'))
    const id=pathname.split('/').at(-1)
    if(method==='GET'&&id==='events'){
      const filter=p.get('privateExtendedProperty')
      return Response.json({items:[...events.values()].filter(e=>!filter||filter==='kramosSync='+e.extendedProperties?.private.kramosSync)})
    }
    const old=events.get(id)
    if(method==='GET')return old?Response.json(old):Response.json({},{status:404})
    writes.push(method)
    if(method==='POST'){
      const row=JSON.parse(body)
      assert.match(row.id,/^[0-9a-v]{5,1024}$/)
      assert(!events.has(row.id))
      assert(!body.includes('Private details'))
      const saved={...row,etag:'"1"'}
      events.set(row.id,saved)
      if(lost){lost=false;throw Error('Lost response')}
      return Response.json(saved)
    }
    assert.equal(headers['If-Match'],old.etag)
    if(stale){stale=false;return Response.json({},{status:412})}
    if(method==='DELETE'){
      events.delete(id)
      return new Response(null,{status:204})
    }
    assert.equal(method,'PATCH')
    const updated={...old,...JSON.parse(body),etag:'"updated"'}
    events.set(id,updated)
    return Response.json(updated)
  }
  const calendar=googleCalendar({query,origin,clientId:'calendar',secret:'test',key:randomBytes(32).toString('base64'),fetcher})
  async function authorize(twoWay,partial=false){
    const {url,cookie}=await calendar.start(user,{twoWay,timeZone:'Asia/Kolkata'})
    const p=new URL(url).searchParams
    tokenScope=p.get('scope')
    assert.equal(tokenScope.includes('calendar.events.owned'),twoWay)
    if(partial)tokenScope=tokenScope.replace('https://www.googleapis.com/auth/calendar.events.owned','')
    p.set('code','ok')
    return calendar.finish(user,cookie,p,workspace)
  }
  const sync=choice=>calendar.sync(user,workspace,choice)
  const read=()=>calendar.read(user,task.date,task.date)
  const old={...task,id:'before'}
  await save([old])
  assert.equal(await authorize(false),'connected')
  assert.equal(await authorize(true,true),'permissions')
  assert.equal((await sync()).status,'readonly')
  assert.equal((await calendar.change(user,{})).status,'readonly')
  assert.equal(await authorize(true),'connected')
  assert(await calendar.enabled(user))
  assert(!await calendar.enabled({id:'other'}))
  assert.equal((await sync()).status,'connected')
  assert.equal(events.size,0)
  await save([{...old,done:true},{...task,date:''}])
  await sync()
  assert.equal(events.size,0)
  lost=true
  await save([old,task])
  assert.equal((await sync()).status,'unavailable')
  assert.equal((await sync()).status,'connected')
  assert.deepEqual(writes,['POST'])
  const [created]=events.values()
  assert.equal(created.start.dateTime,'2026-06-08T03:30:00.000Z')
  assert.equal(created.end.dateTime,'2026-06-08T04:15:00.000Z')
  assert.equal((await read()).events.length,0)
  // An old browser callback cannot replace the current grant or its links.
  assert.equal(await authorize(false),'reconnect')
  assert.equal((await sync()).linked,1)
  assert.equal((await read()).twoWay,true)
  assert.equal(await authorize(true),'connected')
  const moved={...task,time:'14:30',title:'Shifted'}
  await save([old,moved])
  stale=true
  assert.equal((await sync()).status,'conflict')
  assert.equal(events.get(created.id).summary,task.title)
  assert((await sync()).wrote)
  const event=events.get(created.id)
  assert.equal(event.summary,'Shifted')
  assert.equal(event.start.dateTime,'2026-06-08T09:00:00.000Z')
  event.summary='Google edit'
  assert((await sync()).changed)
  assert.deepEqual((await load()).data.tasks[1],{...moved,title:'Google edit'})
  await save([old,{...moved,title:'Local'}])
  event.summary='Other change'
  const result=await sync()
  assert(result.conflict)
  assert.equal((await load()).data.tasks[1].title,'Local')
  assert.equal((await sync({token:result.conflict.token,keep:'google'})).changed,true)
  assert.equal((await load()).data.tasks[1].title,'Other change')
  await save([old])
  assert((await sync()).wrote)
  assert.equal(events.size,0)
  await save([old,moved])
  await sync()
  const [restored]=events.values()
  assert.notEqual(restored.id,created.id)
  events.clear()
  assert((await sync()).changed)
  assert.deepEqual((await load()).data.tasks,[old])
  await save([{...old,title:'Edited old task',time:''}])
  assert((await sync()).wrote)
  const [allDay]=events.values()
  assert.deepEqual(allDay.end,{date:'2026-06-09'})
  const native={id:'native',etag:'"native"',summary:'Outside',start:created.start,end:created.end}
  events.set(native.id,native)
  const [visible]=(await read()).events
  assert.equal(visible.remoteId,'native')
  const input={id:native.id,etag:native.etag,title:'New title',start:visible.start,end:visible.end,operation:'edit'}
  assert.equal((await calendar.change(user,{...input,id:'../other'})).status,'invalid')
  assert.equal((await calendar.change(user,{...input,etag:'stale'})).status,'conflict')
  native.attendees=[{self:false}]
  assert.equal((await calendar.change(user,input)).status,'readonly')
  delete native.attendees
  assert.equal((await calendar.change(user,input)).status,'connected')
  assert.equal(events.get('native').summary,'New title')
  assert.equal((await calendar.change(user,{...input,etag:'"updated"',operation:'delete'})).status,'connected')
  assert(!events.has('native'))
  const [row]=await query('SELECT * FROM kramos.calendar_links')
  assert(!JSON.stringify(row).includes(allDay.id))
  await calendar.disconnect(user)
  assert.equal((await sync()).status,'disconnected')
  assert.equal(events.size,1)
})

test('Weekly schedules keep wall time, exclusions and single-occurrence moves without exporting private progress',async()=>{
  let tasks=[{...task,repeat:[1,3],until:'2026-06-29'}]
  const workspace=async()=>({data:{...initial(),tasks},revision:1})
  const state=initialMirror([],'America/New_York')
  const events=new Map()
  const google={list:async()=>[...events.values()],insert:async row=>{
    events.set(row.id,{...row,etag:'ok'})
    return events.get(row.id)
  },patch:async(id,etag,change)=>Object.assign(events.get(id),change)}
  const sync=()=>reconcile({owner:user.id,workspace,state,google})
  await sync()
  const [event]=events.values()
  assert.equal(event.start.dateTime,'2026-06-08T13:00:00.000Z')
  assert.deepEqual(event.recurrence,['RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20260629T130000Z'])
  const one={...task,seriesId:task.id,originalDate:task.date,id:task.id+'@'+task.date,done:true}
  tasks.push(one)
  assert.equal((await sync()).wrote,false)
  tasks[0].skipped=['2026-06-10']
  one.time='11:00'
  assert((await sync()).wrote)
  assert.equal(events.size,2)
  assert.deepEqual(event.recurrence.slice(1),['EXDATE;TZID=America/New_York:20260608T090000','EXDATE;TZID=America/New_York:20260610T090000'])
})

test('A moved Google occurrence retains its identity and cancellation only skips its own date',async()=>{
  let tasks=[{...task,repeat:[1,3]}]
  const workspace=async(_,revision,next)=>{
    if(!next)return {data:{...initial(),tasks},revision:3}
    assert.equal(revision,3)
    tasks=next.tasks
    return {saved:true}
  }
  const state=initialMirror([],'UTC'),events=new Map()
  const google={list:async()=>[...events.values()],insert:async row=>{
    events.set(row.id,{...row,etag:'ok'})
    return events.get(row.id)
  }}
  const sync=()=>reconcile({owner:user.id,workspace,state,google})
  await sync()
  const [series]=events.values()
  const exception={...series,id:'instance',recurringEventId:series.id,originalStartTime:series.start,
    start:{dateTime:'2026-06-09T11:00:00Z'},end:{dateTime:'2026-06-09T12:00:00Z'},recurrence:[]}
  events.set(exception.id,exception)
  assert.equal((await sync()).changed,true)
  assert.equal(tasks[1].date,'2026-06-09')
  assert.equal(tasks[1].originalDate,task.date)
  assert.equal(tasks[1].time,'11:00')
  assert.equal((await sync()).wrote,false)
  exception.status='cancelled'
  assert.equal((await sync()).changed,true)
  assert.equal(tasks.length,1)
  assert.deepEqual(tasks[0].skipped,[task.date])
})

test('A second device saving mid-pull cannot be overwritten by a stale Google event',async()=>{
  const state=initialMirror([],'UTC')
  const data={...initial(),tasks:[task]}
  let event,revision=1
  const workspace=async(_,rev,next)=>next?{saved:rev===revision}:{data,revision}
  const google={list:async()=>event?[event]:[],insert:async row=>(event={...row,etag:'1'})}
  const sync=()=>reconcile({owner:user.id,workspace,state:structuredClone(state),google})
  await reconcile({owner:user.id,workspace,state,google})
  event.summary='Changed in Google'
  google.list=async()=>{revision++;return [event]}
  await assert.rejects(sync(),{calendarStatus:'retry'})
  assert.equal(data.tasks[0].title,task.title)
})
