import test from 'node:test'
import assert from 'node:assert/strict'
import {dailyProgress,prepareReport,draftCaption,dayNumber,captionSize} from './dailyReport.mjs'
import {updateGoal,goalOn,toggleGoal} from './goalProgress.mjs'
const today='2027-01-01',yesterday='2026-12-31'
const style={titles:true,habits:true,focus:true,start:yesterday,signature:'',heading:'Daily progress'}
const sample={today,date:today,goals:[],projects:[],records:[],tasks:[],log:[],habits:0}

test('counts actual completions, including saved repeats and undated work, once',()=>{
  const base={done:true,completedOn:today,title:'Done'}
  const data=dailyProgress({...sample,records:[
    {...base,id:1,date:yesterday},{...base,id:2,date:today,completedOn:yesterday},
    {...base,id:3,repeat:[5]},{...base,id:'3@'+today,seriesId:3},{...base,id:4,done:false},
    {...base,id:5,completedOn:null},{...base,id:6,date:''}],
    log:[{date:today,minutes:20},{date:yesterday,minutes:60},{date:today,minutes:10}]})
  assert.deepEqual(data.finished.map(r=>r.key),['task/1','task/3@'+today,'task/6'])
  assert.equal(data.minutes,30)
  assert.equal(dayNumber(today,yesterday),2)
  assert.equal(dayNumber(yesterday,today),null)
})

test('goal achievements use a local date, keep history and respect reopening',()=>{
  let g=updateGoal({id:1,title:'Build',term:'long'},45,yesterday)
  g=updateGoal(g,100,today)
  assert.equal(g.completedOn,today)
  assert.deepEqual(goalOn(g,yesterday,today),{percent:45,achieved:false})
  assert.equal(goalOn(g,today,today).achieved,true)
  assert.equal(toggleGoal(g,today).progress,45)
  assert.equal(updateGoal(g,100,'2027-01-03').completedOn,today)
  assert.equal(dailyProgress({...sample,goals:[{title:'Legacy',done:true}]}).targets.length,0)
  g=updateGoal(g,65,today)
  assert.equal(g.done,false)
  assert.equal(g.completedOn,null)
  assert.equal(goalOn(g,today,today).achieved,false)
  assert.equal(goalOn(g,yesterday,today).percent,45)
})
test('a finished project appears on the day its last task was completed',()=>{
  const projects=[{id:'p',goal:'Go live'}]
  const tasks=['2026-12-28',yesterday].map(completedOn=>({project:'p',done:true,completedOn}))
  assert.equal(dailyProgress({...sample,tasks,projects,date:yesterday}).targets[0].achieved,true)
  assert.deepEqual(dailyProgress({...sample,tasks,projects}).targets,[])
  assert.deepEqual(dailyProgress({...sample,tasks,projects,date:'2026-12-28'}).targets,[])
})
test('short and long goals, project progress, privacy, and generated captions',()=>{
  const data=dailyProgress({...sample,habits:2,
    goals:[updateGoal({id:2,title:'Private goal'},100,today)],
    projects:[{id:3,goal:'Release'}],tasks:[{id:1,project:3,done:true},{id:2,project:3}],
    records:[{id:7,done:true,title:'Private task',completedOn:today}]})
  assert.equal(data.targets[1].percent,50)
  const report=prepareReport(data,style,new Set())
  assert.match(draftCaption(report),/Short-term · Private goal \(Achieved\)/)
  assert.match(draftCaption(report),/Long-term · Release \(50%\)/)
  const filtered=prepareReport(data,style,new Set(['goal/2','task/7']))
  assert.doesNotMatch(draftCaption(filtered),/Private/)
  assert.equal(filtered.metrics[0][1],0)
  assert.equal(filtered.metrics[1][1],0)
  const summary=prepareReport(data,{...style,titles:false,focus:false,habits:false},new Set())
  assert.equal(summary.metrics.length,2)
  assert.equal(summary.metrics[1][1],1)
  assert.deepEqual(summary.pages,[[]])
  assert.doesNotMatch(draftCaption(summary),/Private|Release/)
})
test('crowded days preserve all rows across images and fit the X caption budget',()=>{
  const records=Array.from({length:28},(_,i)=>({id:i,title:'Read 📖 '+i,done:true,completedOn:today}))
  const report=prepareReport(dailyProgress({...sample,records}),style,new Set())
  assert.equal(report.pages.length,5)
  assert.equal(report.pages.flat().length,28)
  assert.ok(captionSize(draftCaption(report))<=280)
  assert.equal(captionSize('📖'),2)
  assert.equal(captionSize('https://example.com/test'),23)
})
