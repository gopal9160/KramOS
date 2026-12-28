import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {googleCalendar,readEvents} from '../server/calendar.mjs'
import {cloudHandler} from '../server/cloud.mjs'
import {googleRows,reservations} from './googleEvents.mjs'
import {planDay} from './rescue.mjs'

const from='2026-04-14',to='2026-04-15'
const stamp=(day,h,m)=>new Date(2026,3,day,h,m).toISOString()
const cal={id:'a',start:stamp(14,23,30),end:stamp(15,0,30),busy:true,title:'Call',colorId:'5'}
test('Google events split at local midnight, preserve floating dates and reserve only busy time',()=>{
  const events=[cal,{...cal,id:'b',end:stamp(15,0,0),busy:false},
    {...cal,id:'c',start:from,end:to,allDay:true,busy:false}]
  const rows=googleRows(events,from,to)
  assert.deepEqual(rows.map(t=>[t.date,t.time,t.duration]),[
    [from,'23:30',30],[to,'00:00',30],[from,'23:30',30],[from,'',1440]])
  assert.equal(rows[0].googleColor,'#f6c026')
  assert.equal(new Set(rows.map(r=>r.id)).size,4)
  const locked=reservations(googleRows(events,from,from))
  assert.deepEqual(locked,[{start:1410,end:1440,title:'Call'}])
  const plan=planDay([{id:1,date:from,title:'Write',duration:45}],{today:from,start:1380,end:1440,reservations:locked})
  assert.equal(plan.capacity,30)
  assert(plan.timeline.every(b=>!b.task||b.end<=1410))
  assert.equal(googleRows([{...cal,start:from,end:to,allDay:true}],to,to).length,0)
  const offset={...cal,start:'2026-04-15T05:30:00+05:30',end:'2026-04-15T06:30:00+05:30'}
  assert.deepEqual(googleRows([offset],from,to),googleRows([{...offset,start:'2026-04-15T00:00:00Z',end:'2026-04-15T01:00:00Z'}],from,to))
})

test('Calendar list and event pagination, visible calendars, recurrences, cancellations and duplicates',async()=>{
  const raw={id:'1',iCalUID:'shared',summary:'Planning',start:{dateTime:cal.start},end:{dateTime:cal.end},
    recurringEventId:'series',htmlLink:'https://calendar.google.com/event'}
  const seen=[]
  async function fetcher(url,init){
    assert.equal(init.headers.Authorization,'Bearer test')
    const {pathname,searchParams:p}=new URL(url)
    const next=p.get('pageToken')
    if(pathname.endsWith('calendarList')){
      return Response.json(next?{items:[{id:'work',primary:true,selected:true,summary:'Work'}]}:
        {items:[{id:'other',selected:true},{id:'hidden',selected:false}],nextPageToken:'more'})
    }
    assert.equal(p.get('singleEvents'),'true')
    assert.equal(p.get('showDeleted'),'false')
    assert.equal(p.get('timeZone'),'UTC')
    seen.push(pathname.split('/').at(-2))
    if(pathname.endsWith('/other/events'))return Response.json({items:[{...raw,summary:'Duplicate'}]})
    if(!next)return Response.json({items:[raw,{...raw,id:'2',iCalUID:'gone',status:'cancelled'}],nextPageToken:'again'})
    return Response.json({items:[{...raw,id:'3',start:{date:from},end:{date:to},transparency:'transparent',htmlLink:'https://example.invalid'}]})
  }
  const result=await readEvents(fetcher,'test',from,to)
  assert.equal(result.calendars,2)
  assert.deepEqual(seen,['other','work','work'])
  assert.equal(result.events.length,2)
  assert.equal(result.events[0].calendar,'Work')
  assert.equal(result.events[0].recurring,true)
  assert.equal(result.events[1].link,null)
  assert.equal(result.events[1].allDay,true)
  assert.equal(result.events[1].busy,false)
  for(const invalid of ['2026-02-29','2025-04-01','2026-04-16'])await assert.rejects(readEvents(fetcher,'test',invalid,to),{calendarStatus:'range'})
})

test('Calendar OAuth is bound to the session and matching email, refreshes and disconnects',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  const query=async(q,args)=>(await db.query(q,args)).rows
  const origin='https://kramos.example',endpoint=origin+'/api/cloud'
  let email='other@example.org',scope='',challenge='',exchanges=0,refreshed=0,revoked=false,expired=false
  async function fetcher(url,init){
    const body=init.body
    if(url.endsWith('/token')){
      if(body.get('grant_type')==='refresh_token'){
        refreshed++
        assert.equal(body.get('refresh_token'),'private-refresh')
        if(expired)return Response.json({error:'invalid_grant'},{status:400})
        return Response.json({access_token:'new-access',expires_in:3600})
      }
      exchanges++
      assert.equal(body.get('redirect_uri'),endpoint)
      assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'),challenge)
      return Response.json({access_token:'private-access',refresh_token:'private-refresh',scope,expires_in:3600})
    }
    if(url.endsWith('/userinfo'))return Response.json({email,email_verified:true})
    if(url.endsWith('/revoke')){
      revoked=body.get('token')==='private-refresh'
      return Response.json({})
    }
    if(init.headers.Authorization==='Bearer private-access'||expired)return Response.json({},{status:401})
    assert.equal(init.headers.Authorization,'Bearer new-access')
    return Response.json({items:[]})
  }
  const calendar=googleCalendar({query,origin,clientId:'calendar',secret:'test',key:randomBytes(32).toString('base64'),fetcher})
  const user={id:'owner',email:'owner@example.org'}
  const google={session:async id=>id==='owner'?user:{id:'other',email:'other@example.org'}}
  const handle=cloudHandler({origin,workspace:async()=>({}),authUrl:origin,google,calendar})
  const post=(action,id='owner',account=id)=>handle(new Request(endpoint,{method:'POST',
    headers:{origin,'content-type':'application/json',cookie:id?'__Host-kramos-google='+id:''},
    body:JSON.stringify({action,account,from,to})}))
  const read=async id=>(await (await post('calendar-read',id)).json()).status
  assert.equal((await post('calendar-start','')).status,401)
  assert.equal((await post('calendar-read','other','owner')).status,401)
  assert.equal(await read(),'disconnected')
  async function attempt({id='owner',bad=false,partial=false,cancel=false}={}){
    const response=await post('calendar-start')
    const cookie=response.headers.get('set-cookie')
    assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/)
    const params=new URL((await response.json()).url).searchParams
    assert.equal(params.get('access_type'),'offline')
    assert.equal(params.get('redirect_uri'),endpoint)
    challenge=params.get('code_challenge')
    const requested=params.get('scope')
    assert.deepEqual(requested.split(' ').filter(s=>s.includes('/auth/')).map(s=>s.split('/').at(-1)).sort(),
      ['calendar.calendarlist.readonly','calendar.events.readonly'])
    scope=partial?'email':requested
    const result=await handle(new Request(endpoint+'?state='+(bad?'fake':params.get('state'))+(cancel?'&error=access_denied':'&code=example'),
      {headers:{cookie:'__Host-kramos-google='+id+'; '+cookie.split(';')[0]}}))
    assert.equal(result.status,303)
    assert.match(result.headers.get('cache-control'),/no-store/)
    return new URL(result.headers.get('location')).searchParams.get('calendar')
  }
  assert.equal(await attempt({bad:true}),'invalid')
  assert.equal(await attempt({cancel:true}),'cancelled')
  assert.notEqual(await attempt({id:'other'}),'connected')
  assert.equal(exchanges,0)
  assert.equal(await attempt({partial:true}),'permissions')
  assert.equal(await attempt(),'mismatch')
  assert.equal(await read(),'disconnected')
  email='OWNER@example.org'
  assert.equal(await attempt(),'connected')
  const [row]=await query('SELECT * FROM kramos.calendar_links')
  assert(!JSON.stringify(row).includes('private-'))
  assert.equal(await read('other'),'disconnected')
  assert.equal(await read(),'connected')
  assert.equal(await read(),'connected')
  assert.equal(refreshed,1)
  expired=true
  assert.equal(await read(),'reconnect')
  await post('calendar-disconnect')
  assert(revoked)
  assert.equal(await read(),'disconnected')
})
