import {chromium} from 'playwright-core'
import {preview} from 'vite'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {database} from './server/workspaces.mjs'
import {cloudHandler} from './server/cloud.mjs'

// Only the email provider is simulated. Use the production handler, a real
// embedded PostgreSQL engine and two unrelated browser storage contexts.
const db=new PGlite()
await db.waitReady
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
    return Response.json({},{headers:{'Set-Cookie':token+'='+email+'; Path=/; Secure; HttpOnly; Max-Age=600'}})
  }
  if(path==='sign-out')return Response.json({success:true})
  const email=request.headers.get('cookie').split('=').at(-1)
  return Response.json({user:{id:email,email,emailVerified:true}})
}
const cloud=cloudHandler({origin,workspace,auth,authUrl:'https://invalid.example'})
async function device(width){
  const p=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'})
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(15000)
  await p.route('**/api/cloud',async route=>{
    const req=route.request()
    const response=await cloud(new Request(req.url(),{method:req.method(),headers:{...await req.allHeaders(),cookie:((await req.allHeaders()).cookie||'').replace('neon-auth.session_token=',token+'=')},body:req.postData()}))
    const heads=Object.fromEntries(response.headers)
    if(heads['set-cookie']){
      assert.match(heads['set-cookie'],/Secure; HttpOnly; SameSite=Lax/)
      // Test server is HTTP loopback. Production cookies require HTTPS.
      heads['set-cookie']=heads['set-cookie'].replace('; Secure','').replace('__Secure-','')
    }
    await route.fulfill({status:response.status,headers:heads,body:await response.text()})
  })
  await p.goto(origin)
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
  const b=await device(375)
  await login(b,'owner@example.invalid')
  await b.getByLabel('Priority of Plan release').selectOption('P1')
  await b.waitForSelector('.account-button:has-text("Synced")')
  await a.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await a.waitForFunction(()=>document.querySelector('.rank')?.value==='P1')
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
  await logout(b)
  await login(b,'second@example.invalid')
  await b.waitForSelector('.journal-home')
  assert.equal(await b.locator('.archive-card').count(),0)
  assert.deepEqual(errors,[])
  console.log('Opt-in import, desktop ⇄ mobile, journal persistence, logout and account separation passed')
}finally{
  await browser.close()
  server.httpServer.close()
  await db.close()
}
