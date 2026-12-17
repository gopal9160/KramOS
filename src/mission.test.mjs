import test from 'node:test'
import assert from 'node:assert/strict'
import {createsCycle,movementError,removeTask,stageOf,withStage} from './mission.mjs'
import {planDay} from './rescue.mjs'

const today='2026-12-17'
const a={id:0,title:'Draft',date:today,duration:90,split:true}
const b={id:'b',title:'Review',date:today,dependsOn:[0]}
const c={id:'c',title:'Send',date:today,dependsOn:['b']}
const tasks=[a,b,c]
test('detects direct and indirect dependency cycles',()=>{
  assert(createsCycle(tasks,0,[0]))
  assert(createsCycle(tasks,0,['c']))
  assert(!createsCycle(tasks,'c',[0,'b']))
})
test('validates transitions from calendar, editor and board',()=>{
  assert(movementError(b,'In progress',tasks))
  assert(movementError({...a,subtasks:[{done:false}]},'Done',tasks))
  const done=withStage(a,'Done')
  assert.equal(stageOf(done),'Done')
  assert.equal(movementError(b,'In progress',[done,b,c]),'')
  assert(movementError(done,'To do',[done,withStage(b,'In progress')]))
})
test('deleting a prerequisite removes only affected links',()=>{
  const [review,send]=removeTask(tasks,0)
  assert.deepEqual(review.dependsOn,[])
  assert.deepEqual(send.dependsOn,['b'])
})
test('rescue leaves blocked tasks and protects prerequisite integrity',()=>{
  const plan=planDay(tasks,{today,start:540,end:600})
  assert.equal(plan.blocked.length,2)
  assert.equal(plan.changes.size,0)
  assert.equal(plan.remaining[0].duration,90)
  assert(planDay([withStage(a,'Done'),b,c],{today,start:540,end:600}).changes.has('b'))
})
test('timed blocked work stays reserved without being moved',()=>{
  const plan=planDay([a,{...b,time:'09:00',duration:30}],{today,start:540,end:660})
  assert.equal(plan.capacity,90)
  assert.equal(plan.changes.get(0).time,'09:30')
  assert.equal(plan.changes.has('b'),false)
})
