import {chromium} from 'playwright-core'
import {preview} from 'vite'
import assert from 'node:assert/strict'

const server=await preview({preview:{host:'127.0.0.1',port:4198}})
const browser=await chromium.launch({channel:'msedge'})
const url=server.resolvedUrls.local[0]
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:390,height:830},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.clock.setFixedTime(new Date(2026,11,17,10,0))
  await page.goto(url)
  await page.waitForSelector('.spotlight')
  await page.click('.day-head button')
  await page.fill('.quick-title','Plan the launch')
  await page.click('.composer .new')
  await page.waitForSelector('.rank')
  assert.doesNotMatch(await page.innerText('.spotlight'),/overdue/i)
  await page.click('.plan-row button')
  await page.locator('.rescue .mint').click()
  await page.waitForSelector('.rescue',{state:'hidden'})
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('kram.tasks'))[0].time),'10:00')
  await page.click('nav a[href="#calendar"]')
  await page.getByRole('button',{name:'Delete Plan the launch'}).tap()
  await page.locator('.confirm-delete .danger').tap()
  await page.locator('.saved button:text("Undo")').tap()
  assert.equal(await page.locator('.event-block').count(),1)
  await page.evaluate(()=>{
    const set=(key,value)=>localStorage.setItem('kram.'+key,JSON.stringify(value))
    const name='Project-'+ 'x'.repeat(60)
    set('projects',[{id:'p',name,status:'active',goal:name}])
    set('routines',[{id:'h',name:'Daily check',icon:0,routine:'Morning'}])
    set('journals',[{id:'j',body:'Untitled reflection',date:'2026-12-17',period:'day'}])
    set('tasks',[{id:'t',title:'Work '+name,duration:90,project:'p',date:'2026-12-17',time:'08:00'},
      {id:'inbox',title:'Someday',done:false}])
  })
  await page.reload()
  await page.click('nav a[href="#tasks"]')
  await page.click('.task button:has-text("Someday")')
  await page.fill('.quick-title','Someday soon')
  await page.click('.composer .new')
  await page.waitForSelector('dialog',{state:'hidden'})
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('kram.tasks')).find(t=>t.id==='inbox').date),'')
  const overflow=[]
  for(const route of ['today','tasks','projects','calendar','focus','goals','habits','journals','insights','workspace']){
    await page.click('nav a[href="#'+route+'"]')
    await page.waitForSelector('.screen-'+route)
    for(const width of [320,390,768,1024,1440]){
      await page.setViewportSize({width,height:820})
      if(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1))overflow.push(route+' '+width)
    }
  }
  await page.waitForSelector('.journal:has-text("Daily reflection")')
  await page.click('nav a[href="#habits"]')
  await page.click('#habits .done')
  await page.waitForSelector('#habits .done[aria-pressed=true]')
  await page.clock.setFixedTime(new Date(2026,11,18,0,1))
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.waitForSelector('#habits .done[aria-pressed=false]')
  await page.click('nav a[href="#insights"]')
  assert.equal(await page.locator('.activity button').nth(-2).getAttribute('aria-label'),'2026-12-17 · 0 tasks, 1 habits, 0 minutes')
  assert.deepEqual(errors,[])
  assert.deepEqual(overflow,[])
  console.log('Real task entry to Rescue, touch deletion, inbox edits, daily rollover and all ten pages at five widths passed')
}finally{
  await browser.close()
  server.httpServer.close()
}
