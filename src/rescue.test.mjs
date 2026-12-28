import test from 'node:test'
import assert from 'node:assert/strict'
import {applyPlan, freeSlots, planDay,planningTasks,mergePlan} from './rescue.mjs'

const today='2026-12-16', tomorrow='2026-12-17'
const window={today,start:540,end:660}
const task={id:1,date:today,title:'Study',duration:60}
const call={id:2,date:today,title:'Call',meeting:true,time:'09:30',duration:30}

test('empty deadlines from the task editor are optional, including for the inbox',()=>{
  const normal={...task,deadline:''}
  const inbox={...normal,id:3,date:''}
  const plan=planDay([normal,inbox],window)
  assert.equal(plan.workload,60)
  assert.equal(plan.changes.get(normal.id)?.time,'09:00')
  assert.equal(plan.remaining.length,0)
  assert.equal(planDay([normal],{...window,end:550}).remaining[0].urgent,false)
  assert.equal(planDay([inbox],{...window,includeInbox:true}).changes.size,1)
})
test('day-only deadlines allow the full day and blocked overnight work reserves time',()=>{
  const due={...task,deadline:today}
  assert.equal(planDay([due],window).changes.get(task.id)?.time,'09:00')
  const early={...task,id:4,deadline:today+'T10:00'}
  assert.deepEqual([...planDay([due,early],window).changes.keys()],[4,1])
  const blocked={...task,id:3,date:'2026-12-15',time:'23:30',dependsOn:[1]}
  assert.equal(planDay([task,blocked],{today,start:0,end:90}).changes.get(task.id).time,'00:30')
})

test('a chosen task can go first and displaced deadlines stay visible',()=>{
  const due={...task,id:3,deadline:today+'T10:00'}
  const plan=planDay([due,task],{...window,firstId:task.id})
  assert.equal(plan.changes.get(task.id).time,'09:00')
  assert.equal(plan.remaining[0].urgent,true)
})
test('a repeating meeting protects midnight and only today’s changed task is stored',()=>{
  const repeat=[0,1,2,3,4,5,6]
  const records=[{...task,repeat,date:'2026-12-14'},{...call,time:'23:30',duration:60,repeat,date:'2026-12-14'}]
  const tasks=planningTasks(records,today)
  const plan=planDay(tasks,{today,start:0,end:90})
  assert.equal(plan.workload,60)
  const next=mergePlan(records,tasks,plan,tomorrow)
  assert.deepEqual(next.slice(0,2),records)
  assert.equal(next.length,3)
  assert.equal(next[2].time,'00:30')
  assert.equal(next[2].originalDate,today)
  assert.equal(planningTasks(next,today).filter(t=>t.seriesId===1).length,1)
  assert.equal(planningTasks(next,tomorrow).find(t=>t.originalDate===tomorrow&&t.seriesId===1).time,undefined)
})

test('a fixed block crossing midnight reserves the next morning',()=>{
  const overnight={...call,date:'2026-12-15',time:'23:30',duration:60}
  const plan=planDay([task,overnight],{today,start:0,end:90})
  assert.equal(plan.capacity,60)
  assert.equal(plan.changes.get(1).time,'00:30')
})

test('nested, overlapping, touching and out-of-window blocks',()=>{
  assert.deepEqual(freeSlots(540,660,[
    {start:585,end:615},{start:570,end:600},{start:580,end:590},
    {start:615,end:620},{start:660,end:750},{start:510,end:545}
  ]),[{start:545,end:570},{start:620,end:660}])
})
test('first fit leaves the short gap for a short task and keeps fixed time intact',()=>{
  const list=[task,call,{...task,id:3,duration:30}]
  const plan=planDay(list,window)
  assert.equal(plan.capacity,90)
  assert.deepEqual(applyPlan(list,plan,tomorrow).map(t=>t.time),['10:00','09:30','09:00'])
  assert.equal(task.time,undefined)
})
test('deadline outranks priority, equal deadlines use priority',()=>{
  const list=[task,{...task,id:3,priority:'P1'},{...task,id:4,deadline:today+'T10:00'}]
  const plan=planDay(list,window)
  assert.deepEqual([...plan.changes.keys()],[4,3])
  assert.equal(applyPlan(list,plan,tomorrow)[0].date,tomorrow)
})
test('missed deadlines are flagged, never rolled forward',()=>{
  const urgent={...task,deadline:today+'T09:20',time:'09:10'}
  const plan=planDay([urgent],window)
  assert.equal(plan.remaining[0].urgent,true)
  assert.equal(applyPlan([urgent],plan,tomorrow)[0].date,today)
})
test('partial tasks keep their total duration and unique ids',()=>{
  const list=[{...task,duration:90,split:true},call]
  const plan=planDay(list,window)
  const [a,b]=applyPlan(list,plan,tomorrow)
  assert.equal(a.duration,60)
  assert.equal(b.duration,30)
  assert.equal(b.date,tomorrow)
  assert.notEqual(a.id,b.id)
})
test('completed, future and inbox records stay untouched by default',()=>{
  const list=[{...task,done:true},{...task,id:2,date:tomorrow},{...task,id:3,date:''}]
  const plan=planDay(list,window)
  assert.equal(plan.workload,0)
  assert.deepEqual(applyPlan(list,plan,tomorrow),list)
  assert.equal(planDay(list,{...window,includeInbox:true}).workload,60)
})
test('overlapping break and meeting count once, incomplete fixed tasks require review',()=>{
  const plan=planDay([call,{...task,fixed:true}],{...window,pause:{start:585,end:615}})
  assert.equal(plan.capacity,75)
  assert.equal(plan.warnings.length,1)
})
