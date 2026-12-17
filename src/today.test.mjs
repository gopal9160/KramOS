import test from 'node:test'
import assert from 'node:assert/strict'
import {nextAction} from './today.mjs'
const today='2026-12-17'
const long={id:1,date:today,duration:60,priority:'P1'}
const short={id:2,date:today,duration:15}
const call={id:3,date:today,time:'10:30',meeting:true,duration:30}
const pick=rows=>nextAction(rows,today,600)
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
