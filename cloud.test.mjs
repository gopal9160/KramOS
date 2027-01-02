import {chromium} from 'playwright-core'
import {preview} from 'vite'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {database} from './server/workspaces.mjs'
import {cloudHandler} from './server/cloud.mjs'
import {supportInbox} from './server/account.mjs'
import {googleAccounts,googleRedirect} from './server/google.mjs'

// Simulate both identity providers. Use the production handler, a real
// embedded PostgreSQL engine and two unrelated browser storage contexts.
const db=new PGlite()
await db.waitReady
await db.exec(`CREATE SCHEMA neon_auth;
  CREATE TABLE neon_auth."user" (id text PRIMARY KEY,email text,"emailVerified" boolean);
  CREATE TABLE neon_auth.session (owner text REFERENCES neon_auth."user"(id) ON DELETE CASCADE);
  CREATE TABLE neon_auth.verification (identifier text);
  INSERT INTO neon_auth.verification VALUES ('sign-in-otp-second@example.invalid'),('sign-in-otp-owner@example.invalid');
  CREATE TABLE neon_auth.account (owner text REFERENCES neon_auth."user"(id) ON DELETE CASCADE);
  INSERT INTO neon_auth."user" VALUES ('owner@example.invalid','owner@example.invalid',true)`)
const server=await preview({preview:{host:'127.0.0.1',port:4196}})
const origin=new URL(server.resolvedUrls.local[0]).origin
const workspace=database(async(q,args)=>(await db.query(q,args)).rows)
const browser=await chromium.launch({channel:'msedge'})
const errors=[]
const token='__Secure-neon-auth.session_token'
const auth=async(_,request,path)=>{
  if(path==='email-otp/send-verification-otp')return Response.json({success:true})
  if(path==='sign-in/email-otp'){
    const {email,otp}=await request.json()
    if(otp!=='123456')return Response.json({},{status:400})
    await db.query('INSERT INTO neon_auth."user" VALUES ($1,$1,true) ON CONFLICT DO NOTHING',[email])
    return Response.json({user:{id:email,email,emailVerified:true}},{headers:{'Set-Cookie':token+'='+email+'; Path=/; Secure; HttpOnly; Max-Age=600'}})
  }
  if(path==='sign-out')return Response.json({success:true})
  const email=request.headers.get('cookie').split('=').at(-1)
  return Response.json({user:{id:email,email,emailVerified:true}})
}
const google=googleAccounts(async(q,args)=>(await db.query(q,args)).rows)
let calendarEvents=[]
let calendarLinked=true,twoWay=false,cycles=0
const calendar={
  async read(){
    return calendarLinked?{status:'connected',events:calendarEvents,calendars:1,twoWay}:{status:'disconnected'}
  },
  async enabled(){return twoWay&&calendarLinked},
  async sync(){
    cycles++
    return {status:calendarLinked?'connected':'disconnected',linked:1}
  },
  async change(user,input){
    assert.equal(user.id,'owner@example.invalid')
    assert.equal(input.id,'personal')
    assert.equal(input.etag,'"version"')
    calendarEvents=input.operation==='delete'?[]:[{...calendarEvents[0],title:input.title,start:input.start,end:input.end}]
    return {status:'connected'}
  },
  async disconnect(){
    calendarLinked=false
    return {status:'disconnected'}
  }
}
const cloudConfig={origin,workspace,auth,authUrl:'https://invalid.example',google,
  supportEmail:'owner@example.invalid',
  support:supportInbox(async(q,args)=>(await db.query(q,args)).rows),
  deletionEnabled:async()=>true,
  calendar,
  googleClientId:'test',verify:async(credential,clientId,nonce)=>
    credential==='test-'+nonce&&clientId==='test'?{subject:'google-test',email:'owner@example.invalid'}:null}
const cloud=cloudHandler(cloudConfig)
const direct=cloudHandler({...cloudConfig,redirect:googleRedirect({origin,clientId:'test',secret:'example',
  fetcher:async(url,{body})=>Response.json({id_token:body.get('code')})})})
async function device(width,sameTab=false){
  const p=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'})
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(25000)
  await p.route('https://accounts.google.com/gsi/client',route=>route.fulfill({
    contentType:'application/javascript',
    body:`window.google={accounts:{id:{
      initialize(options){this.options=options},
      renderButton(target){
        const button=document.createElement('button')
        button.type='button'
        button.textContent='Sign in with Google'
        button.onclick=()=>this.options.callback({credential:'test-'+this.options.nonce})
        target.append(button)
      }
    }}}`
  }))
  if(sameTab){
    await p.route('https://accounts.google.com/gsi/**',route=>route.abort())
    await p.route('https://accounts.google.com/o/oauth2/v2/auth?*',route=>{
      const params=new URL(route.request().url()).searchParams
      const callback=origin+'/api/cloud?state='+params.get('state')
      return route.fulfill({contentType:'text/html',body:
        '<a href="'+callback+'&error=access_denied">Cancel test login</a>'+
        '<a href="'+callback+'&code=test-'+params.get('nonce')+'">Approve test login</a>'})
    })
  }
  await p.route('**/api/cloud*',async route=>{
    const req=route.request()
    const requestHeaders=await req.allHeaders()
    requestHeaders.cookie=(requestHeaders.cookie||'').replace('neon-auth.session_token=',token+'=').replaceAll('kramos-','__Host-kramos-')
    const handler=sameTab?direct:cloud
    const response=await handler(new Request(req.url(),{method:req.method(),headers:requestHeaders,body:req.postData()}))
    const heads=Object.fromEntries(response.headers)
    delete heads['set-cookie']
    for(const cookie of response.headers.getSetCookie()){
      assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/)
      const [name,value]=cookie.split(';')[0].split('=')
      await p.context().addCookies([{name:name.replace(/^__(Host|Secure)-/,''),value,url:origin,httpOnly:true,
        expires:value?Math.floor(Date.now()/1000)+600:1}])
    }
    await route.fulfill({status:response.status,headers:heads,body:await response.text()})
  })
  await p.goto(origin)
  await p.click('.welcome-copy .mint')
  await p.waitForSelector('.spotlight')
  return p
}
async function login(p,email){
  await p.click('.account-button')
  await p.fill('.cloud-form input[type=email]',email)
  await p.click('.cloud-form .mint')
  await p.fill('[name=otp]','123456')
  await p.click('.cloud-form .mint')
  await p.waitForSelector('.account-button:has-text("Synced")')
}
async function logout(p){
  await p.click('.account-button')
  await p.click('.cloud-form button:has-text("Sign out")')
  await p.waitForSelector('.account-button:has-text("Sign in")')
}
try{
  const a=await device(1440)
  await a.fill('[aria-label="First priority"]','Plan release')
  await a.keyboard.press('Enter')
  await a.waitForSelector('.rank')
  await login(a,'owner@example.invalid')
  await a.waitForSelector('.guest-import')
  assert.equal(await a.locator('.rank').count(),0)
  await a.click('button:has-text("Import browser data")')
  await a.waitForSelector('.rank')
  await a.waitForSelector('.account-button:has-text("Synced")')
  await a.click('.account-button')
  await a.click('button:has-text("Import browser data")')
  await a.waitForSelector('.cloud-form [role=alert]:has-text("already in this account")')
  await a.keyboard.press('Escape')
  await a.waitForSelector('dialog',{state:'hidden'})
  assert.equal(await a.locator('.rank').count(),1)
  const b=await device(375)
  await b.click('.account-button')
  await b.click('.google-login button')
  await b.waitForSelector('.account-button:has-text("Synced")')
  await b.getByLabel('Priority of Plan release').selectOption('P1')
  await b.waitForSelector('.account-button:has-text("Synced")')
  await a.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await a.waitForFunction(()=>document.querySelector('.rank')?.value==='P1')
  // A clean device with third-party sign-in scripts blocked can still log in
  // without popups, cancel, retry, and return to the selected page.
  const c=await device(360,true)
  await c.goto(origin+'/#calendar')
  await c.click('button:has-text("Connect Google Calendar")')
  const directButton=c.getByRole('button',{name:'Sign in with Google',exact:true})
  await directButton.waitFor()
  await c.waitForFunction(()=>document.querySelector('.google-direct img')?.naturalWidth>0)
  assert(await c.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await directButton.click()
  await c.click('a:has-text("Cancel test login")')
  await c.waitForSelector('.cloud-form [role=alert]:has-text("cancelled")')
  assert.equal(c.url(),origin+'/#calendar')
  await directButton.click()
  await c.click('a:has-text("Approve test login")')
  await c.waitForSelector('.account-button:has-text("Synced")')
  assert.equal(c.url(),origin+'/#calendar')
  await c.reload()
  await c.waitForSelector('.account-button:has-text("Synced")')
  await c.goto(origin+'/#today')
  assert.equal(await c.getByLabel('Priority of Plan release').inputValue(),'P1')
  assert.equal(c.context().pages().length,1)
  await c.close()
  console.log('Google same-tab sign-in, blocked external script, cancellation, retry, session and page restoration passed')
  const local=new Date()
  local.setHours(10,0,0,0)
  const date=[local.getFullYear(),local.getMonth()+1,local.getDate()].map(v=>String(v).padStart(2,'0')).join('-')
  const meeting={id:'meet',title:'Project huddle',start:local.toISOString(),end:new Date(+local+3600000).toISOString(),
    link:'https://calendar.google.com/calendar/event',calendar:'Team',colorId:'3',busy:true,recurring:true}
  calendarEvents=[meeting,{...meeting,id:'day',title:'Team offsite',allDay:true,busy:false,
    start:date,end:new Date(Date.parse(date)+86400000).toISOString().slice(0,10)}]
  for(const page of [a,b]){
    await page.goto(origin+'/#calendar')
    await page.waitForSelector('.date-strip [data-google]:has-text("Team offsite")')
    const timed=page.locator('.event-block[data-google]:has-text("Project huddle")')
    await timed.waitFor()
    assert.equal(await timed.locator('.resize-event,.event-tools').count(),0)
    await timed.locator('button').click()
    await page.waitForSelector('dialog:has-text("Read-only")')
    assert.equal(await page.locator('dialog a').getAttribute('href'),meeting.link)
    await page.keyboard.press('Escape')
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  await b.goto(origin+'/#today')
  await b.waitForSelector('.schedule-preview .upcoming-event:has-text("Team offsite")')
  assert.equal(await b.locator('.plan-row ~ .day-line:has-text("Team offsite")').count(),0)
  assert.equal(await b.locator('.upcoming-event:has-text("Team offsite") time').innerText(),'All day')
  await b.click('.upcoming-event:has-text("Team offsite")')
  await b.waitForSelector('.date-strip [data-google]:has-text("Team offsite")')
  for(const name of ['Week','Month']){
    await a.getByRole('button',{name,exact:true}).click()
    await a.waitForSelector((name==='Week'?'.week':'.month-table')+' [data-google]:has-text("Project huddle")')
  }
  calendarEvents=[{...meeting,title:'Updated huddle'}]
  await a.getByLabel('Refresh Google Calendar').click()
  await a.waitForSelector('[data-google]:has-text("Updated huddle")')
  assert.equal(await a.locator('[data-google]').count(),1)
  calendarEvents=[]
  await a.getByLabel('Refresh Google Calendar').click()
  await a.waitForSelector('[data-google]',{state:'detached'})
  await a.waitForSelector('.calendar-source:has-text("Read-only")')
  await a.getByRole('button',{name:'Google Calendar',exact:true}).click()
  await a.getByRole('button',{name:'Enable two-way sync'}).waitFor()
  await a.keyboard.press('Escape')
  await b.goto(origin+'/?calendar=invalid#calendar')
  await b.waitForSelector('dialog:has-text("request expired")')
  await b.getByRole('button',{name:'Enable two-way sync'}).waitFor()
  assert.equal(b.url(),origin+'/#calendar')
  await b.keyboard.press('Escape')
  twoWay=true
  calendarEvents=[{...meeting,remoteId:'personal',etag:'"version"'}]
  await b.reload()
  await b.click('.event-block[data-google] button')
  await b.fill('.google-edit input[name=title]','Rescheduled huddle')
  assert(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await b.click('.google-edit button:has-text("Save changes")')
  await b.click('.event-block[data-google]:has-text("Rescheduled huddle") button')
  await b.getByRole('button',{name:'Delete',exact:true}).click()
  assert.equal(calendarEvents.length,1)
  await b.getByRole('button',{name:'Confirm delete',exact:true}).click()
  await b.waitForSelector('[data-google]',{state:'detached'})
  assert.equal(calendarEvents.length,0)
  const before=cycles
  await b.click('.calendar-head .mint')
  await b.fill('.quick-title','Calendar write test')
  const synced=b.waitForResponse(r=>r.request().postData()?.includes('"calendar-sync"'))
  await b.keyboard.press('Enter')
  await synced
  assert(cycles>before)
  await b.getByRole('button',{name:'Google Calendar',exact:true}).click()
  await b.getByRole('button',{name:'Sync now',exact:true}).waitFor()
  await b.waitForSelector('dialog:has-text("1 linked event")')
  await b.keyboard.press('Escape')
  await b.waitForSelector('.calendar-source:has-text("Two-way")')
  assert(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('Mobile two-way sync, Google edit, delete confirmation and refresh after task creation passed')
  // Resume the desktop tab and receive the mobile task before opening a new editor.
  const pulled=a.waitForResponse(r=>r.request().postData()?.includes('"action":"sync"'))
  await a.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await pulled
  await a.getByRole('button',{name:'Google Calendar',exact:true}).click()
  await a.getByRole('button',{name:'Disconnect',exact:true}).click()
  await a.waitForSelector('button:has-text("Connect Google Calendar")')
  assert.equal(calendarLinked,false)
  assert(!JSON.stringify((await workspace('owner@example.invalid',-1)).data).includes('huddle'))
  console.log('Read-only Google events, all-day, day/week/month, mobile, refresh, removal and disconnect passed')
  await a.click('nav a[href="#journals"]')
  await a.click('.journal-new')
  await a.fill('.notebook textarea','Private test entry')
  await a.waitForSelector('.account-button:has-text("Synced")')
  await a.getByRole('button',{name:'Done',exact:true}).click()
  await b.goto(origin+'/#journals')
  await b.reload()
  await b.waitForSelector('.archive-card:has-text("Private test entry")')
  assert(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.equal(await b.evaluate(()=>localStorage.getItem('kram.journals')),'[]')
  // Unreadable guest data must not prevent the user from opening their account.
  await b.evaluate(()=>localStorage.setItem('kram.tasks','{bad json'))
  await b.reload()
  await b.waitForSelector('.account-button:has-text("Synced")')
  await b.click('.account-button')
  await b.waitForSelector('.cloud-form [role=alert]:has-text("could not be read")')
  assert.equal(await b.locator('.guest-import').count(),0)
  await b.keyboard.press('Escape')
  await b.waitForSelector('dialog',{state:'hidden'})
  await b.evaluate(()=>localStorage.setItem('kram.tasks','[]'))
  await b.click('.identity')
  const large={format:'KramOS',version:1,data:{
    tasks:[],projects:[],goals:[],routines:[],journals:[],journalDrafts:[],focusLog:[],
    notes:[{id:'one',title:'Large note',body:'a'.repeat(4000000)}]
  }}
  await b.setInputFiles('input[type=file]',{name:'large.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(large))})
  await b.waitForSelector('.backups [role=alert]:has-text("4 MB")')
  assert.equal(await b.locator('.backups .danger').count(),0)
  await b.keyboard.press('Escape')
  await b.waitForSelector('dialog',{state:'hidden'})
  await b.waitForSelector('.archive-card:has-text("Private test entry")')
  await logout(b)
  await login(b,'second@example.invalid')
  await b.waitForSelector('.journal-home')
  assert.equal(await b.locator('.archive-card').count(),0)
  await b.goto(origin+'/#settings')
  await b.waitForSelector('.settings-person:has-text("second@example.invalid")')
  const inboxRequest=(email,action,reference)=>cloud(new Request(origin+'/api/cloud',{method:'POST',
    headers:{origin,'content-type':'application/json',cookie:token+'='+email},
    body:JSON.stringify({action,account:email,reference})}))
  assert.equal((await inboxRequest('second@example.invalid','inbox')).status,403)
  await b.click('.settings-page button:has-text("Sync now")')
  await b.click('.settings-page button:has-text("Manage account")')
  await b.waitForSelector('dialog button:has-text("Sign out")')
  await b.keyboard.press('Escape')
  await b.waitForSelector('dialog',{state:'hidden'})
  await b.fill('#workspace-name','Temporary workspace')
  await b.click('.settings-actions button')
  await b.waitForSelector('.settings-row strong:has-text("Synced")')
  await google.signIn({subject:'temporary',email:'second@example.invalid'})
  await db.exec("INSERT INTO neon_auth.session VALUES ('second@example.invalid'); INSERT INTO neon_auth.account VALUES ('second@example.invalid')")
  assert.equal(await google.erase({id:'second@example.invalid',email:'second@example.invalid'},'owner@example.invalid',1),false)
  await db.exec("CREATE TABLE kramos.calendar_links(owner_id text PRIMARY KEY); INSERT INTO kramos.calendar_links VALUES ('second@example.invalid'),('owner@example.invalid')")
  await b.click('.settings-group .erase')
  await b.click('.erase-form .erase')
  await b.fill('.erase-form [name=otp]','123456')
  await b.fill('.erase-form [name=confirm]','DEL')
  await b.click('.erase-form .erase')
  await b.waitForSelector('.erase-form [role=alert]:has-text("Type DELETE")')
  await b.fill('.erase-form [name=otp]','000000')
  await b.fill('.erase-form [name=confirm]','DELETE')
  await b.click('.erase-form .erase')
  await b.waitForSelector('.erase-form [role=alert]:has-text("Invalid")')
  assert.ok((await workspace('second@example.invalid',-1)).revision)
  await b.click('.erase-form button:has-text("Send a new code")')
  await b.waitForSelector('.erase-form [role=status]:has-text("New code sent")')
  assert.equal(await b.inputValue('.erase-form [name=otp]'),'')
  assert.equal(await b.inputValue('.erase-form [name=confirm]'),'DELETE')
  await b.fill('.erase-form [name=otp]','123 456')
  await b.fill('.erase-form [name=confirm]',' delete ')
  await b.getByRole('button',{name:'Permanently delete account',exact:true}).click()
  await b.waitForSelector('.welcome-copy')
  await b.waitForSelector('[role=status]:has-text("account was deleted")')
  assert.deepEqual((await db.query('SELECT identifier FROM neon_auth.verification')).rows,[{identifier:'sign-in-otp-owner@example.invalid'}])
  assert.equal((await workspace('second@example.invalid',-1)).revision,0)
  assert.deepEqual((await db.query('SELECT id FROM neon_auth."user"')).rows,[{id:'owner@example.invalid'}])
  assert.equal((await db.query('SELECT * FROM neon_auth.session UNION ALL SELECT * FROM neon_auth.account')).rows.length,0)
  assert.deepEqual((await db.query('SELECT owner_id FROM kramos.calendar_links')).rows,[{owner_id:'owner@example.invalid'}])
  assert.equal((await db.query("SELECT * FROM kramos.google_sessions WHERE subject='temporary'")).rows.length,0)
  assert.ok((await workspace('owner@example.invalid',-1)).revision)
  await b.click('footer a[href="#terms"]')
  await b.waitForSelector('.welcome-data h1:has-text("Terms of use")')
  await b.click('footer a[href="#contact"]')
  await b.fill('.contact-form textarea','Test request')
  await b.click('.contact-form button')
  await b.waitForSelector('.welcome-data code')
  assert.deepEqual((await db.query('SELECT message,reply FROM kramos.support')).rows,[{message:'Test request',reply:null}])
  const reference=await b.textContent('.welcome-data code')
  assert.equal((await inboxRequest('second@example.invalid','close-request',reference)).status,403)
  await a.goto(origin+'/#settings')
  await a.click('button:has-text("Open inbox")')
  await a.waitForSelector('.inbox-item:has-text("Test request")')
  a.once('dialog',dialog=>dialog.accept())
  await a.click('button:has-text("Close and delete")')
  await a.waitForSelector('text=No open requests')
  assert.equal((await db.query('SELECT * FROM kramos.support')).rows.length,0)
  console.log('Verified deletion, invalid code, account isolation, terms and guest feedback passed')
  assert.deepEqual(errors,[])
  console.log('Email ⇄ Google, opt-in import, mobile sync, journal persistence, logout and account separation passed')
}finally{
  await browser.close()
  server.httpServer.close()
  await db.close()
}
