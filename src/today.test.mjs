import test from 'node:test'
import assert from 'node:assert/strict'
import {nextAction,taskList} from './today.mjs'
const today='2026-12-17'
const long={id:1,date:today,duration:60,priority:'P1'}
const short={id:2,date:today,duration:15}
const call={id:3,date:today,time:'10:30',meeting:true,duration:30}
const pick=rows=>nextAction(rows,today,600)
test('yesterday’s recurring meeting is selectable until it ends, without duplicate exceptions',()=>{
  const series={...call,date:'2026-12-16',time:'23:50',repeat:[3]}
  const rows=taskList([series],today,15)
  assert.equal(rows.length,2)
  assert.equal(rows[0].date,series.date)
  assert.equal(taskList([series,rows[0]],today,15).length,2)
  assert.equal(taskList([series],today,20).length,1)
})
test('an empty deadline never outranks an urgent task or displays an overdue message',()=>{
  const ordinary={...short,deadline:''}
  assert.equal(pick([ordinary]).reason,'On your list today')
  assert.equal(pick([ordinary,{...long,deadline:today+'T11:00'}]).task.id,1)
})
test('an active meeting wins over a flexible time block even across midnight',()=>{
  const flexible={...long,time:'09:45'}
  assert.equal(pick([flexible,{...call,time:'09:55'}]).task.id,3)
  const overnight={...call,date:'2026-12-16',time:'23:50'}
  assert.equal(nextAction([long,overnight],today,10).task.id,3)
})
test('fits short work before the next meeting',()=>{
  assert.equal(pick([long,short,call]).task,short)
  assert(pick([long,call]).upcoming)
})
test('skips blocked, finished and future work',()=>{
  assert.equal(pick([{...long,dependsOn:[2]},short]).task,short)
  assert.equal(pick([{...long,done:true},{...short,date:'2026-12-18'}]).task,undefined)
})
test('prefers a live meeting over flexible work',()=>{
  assert.equal(pick([long,{...call,time:'09:55'}]).task.id,3)
})
test('Today protects busy calendar time without turning Google events into tasks',()=>{
  const event={id:'g',date:today,busy:true,time:'10:20',duration:30}
  const choose=(tasks,minute=600)=>nextAction(tasks,today,minute,[event])
  assert.equal(choose([long,short]).task,short)
  assert.equal(choose([{...long,started:true},short]).task,short)
  assert.deepEqual(choose([long,call]),{appointment:event,upcoming:true})
  assert.deepEqual(choose([short],620),{appointment:event,upcoming:false})
  assert.equal(choose([long],650).task,long)
  assert.equal(nextAction([long],today,625,[{...event,busy:false},{...event,time:''}]).task,long)
  assert.equal(choose([]).appointment,undefined)
})
