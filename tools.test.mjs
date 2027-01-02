import {chromium} from 'playwright-core'
import {preview} from 'vite'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const browser=await chromium.launch({channel:'msedge'})
const server=await preview({preview:{host:'127.0.0.1',port:4193}})
try{
  const p=await browser.newPage({viewport:{width:375,height:840}})
  p.setDefaultTimeout(10000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(server.resolvedUrls.local[0]+'#today')
  await p.fill('[aria-label="First priority"]','Review outline !1')
  await p.keyboard.press('Enter')
  const priority=p.getByLabel('Priority of Review outline')
  assert.equal(await priority.inputValue(),'P1')
  await priority.selectOption('P3')
  await p.reload()
  assert.equal(await priority.inputValue(),'P3')
  await p.click('.all-pages')
  await p.click('.matches button:has-text("Goals")')
  await p.click('button:text("Add goal")')
  await p.fill('[name=title]','Publish guide')
  await p.click('form .new')
  await p.waitForSelector('dialog',{state:'hidden'})
  await p.keyboard.press('Control+k')
  await p.fill('.finder input','publish')
  await p.keyboard.press('Enter')
  assert.equal(await p.inputValue('dialog [name=title]'),'Publish guide')
  await p.keyboard.press('Escape')
  await p.waitForSelector('dialog',{state:'hidden'})
  await p.click('.identity')
  const [download]=await Promise.all([p.waitForEvent('download',{timeout:20000}),
    p.getByRole('button',{name:'Download backup'}).click()])
  const buffer=await readFile(await download.path())
  const file=JSON.parse(buffer)
  assert.equal(file.data.tasks[0].priority,'P3')
  assert.equal(file.data.goals[0].title,'Publish guide')
  const upload=buffer=>p.setInputFiles('input[type=file]',{name:'file.json',mimeType:'application/json',buffer})
  await upload(Buffer.from('{}'))
  await p.waitForSelector('.backups [role=alert]')
  file.data.goals[0].title='Restored goal'
  await upload(Buffer.from(JSON.stringify(file)))
  await p.click('button:text("Replace and restore")')
  await p.waitForSelector('button:text("Restored goal")')
  await p.click('.all-pages')
  await p.click('.matches button:has-text("Insights")')
  await p.waitForSelector('.activity')
  assert.equal(await p.locator('.activity button').count(),91)
  await p.locator('.activity button').first().click()
  assert.equal(await p.locator('.activity button').first().getAttribute('aria-pressed'),'true')
  for(const width of [320,390,768,1440]){
    await p.setViewportSize({width,height:840})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow '+width)
  }
  assert.deepEqual(errors,[])
  await p.evaluate(()=>localStorage.setItem('kram.tasks','{invalid'))
  await p.reload()
  await p.waitForSelector('#root > a[download]')
  assert.equal(await p.evaluate(()=>localStorage.getItem('kram.tasks')),'{invalid')
  console.log('Priority, menu, search, backup, restore, activity and recovery checks passed')
}finally{
  await browser.close()
  server.httpServer.close()
}
