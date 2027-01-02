import test from 'node:test'
import assert from 'node:assert/strict'
import {challengeStats,checkDay,logTarget,targetStats} from './challenges.mjs'
import {targetOptions,automaticProgress,focusLinks} from './challenges.mjs'
import {backup,restore,validateBackup} from './backup.mjs'
import {MemoryStore,validateWorkspace} from './cloudData.mjs'

const row={id:'a',title:'Practice',start:'2028-02-28',days:4,checks:[]}
test('linked work is derived once, respects dates and uses exact minutes before rounding',()=>{
  const targets=['tasks','hours','minutes','sessions','manual'].map(tracking=>({
    id:tracking,tracking,title:tracking,goal:10,log:{[row.start]:2},linkedOnly:tracking==='minutes'
  }))
  const options=targetOptions([{...row,targets}])
  const [task,hours,minutes,sessions]=options.map(o=>o.key)
  const saved={id:'a@'+row.start,title:'Read',targetLinks:[task,task,minutes],done:true,completedOn:row.start}
  assert.deepEqual(focusLinks(options),[hours,sessions])
  const targetLinks=focusLinks(options,saved)
  assert.deepEqual(targetLinks,[hours,minutes,sessions])
  const log=[1,2,3].map(id=>({id,date:row.start,minutes:20,targetLinks}))
  log.push({id:4,date:row.start,minutes:20},{id:5,date:'2028-03-03',minutes:60,targetLinks})
  const rows=[saved,{...saved,id:'a',repeat:[1]},{...saved,id:'b',completedOn:'2028-02-26'}]
  const auto=automaticProgress(options,rows,log)
  assert.equal(targetStats(targets[0],row.start,auto.get(task)).total,3)
  assert.equal(targetStats(targets[1],row.start,auto.get(hours)).total,3)
  assert.equal(auto.get(minutes)[row.start],60)
  assert.equal(auto.get(sessions)[row.start],3)
  assert.equal(automaticProgress(options,[{...saved,done:false}],log).has(task),false)
  assert.equal(automaticProgress(options,[],log).has(task),false)
  assert.equal(targets[0].log[row.start],2)
  const file=backup(new MemoryStore())
  Object.assign(file.data,{tasks:[saved],focusLog:log,challenges:[{...row,targets}]})
  assert.deepEqual(validateWorkspace(file.data),file.data)
  file.data.tasks[0].targetLinks=[{}]
  assert.throws(()=>validateWorkspace(file.data))
})
test('target totals use the selected day, preserve decimals and allow correction',()=>{
  const today='2028-02-29'
  let item={...row,targets:[{id:'t',title:'Hours',goal:1,log:{}}]}
  const stats=date=>targetStats(item.targets[0],date)
  item=logTarget(item,'t',row.start,.1,today)
  item=logTarget(item,'t',today,.2,today)
  assert.equal(stats(today).total,.3)
  assert.equal(stats(row.start).total,.1)
  assert.equal(stats(today).percent,30)
  item=logTarget(item,'t',today,1.5,today)
  assert.equal(stats(today).total,1.6)
  assert.equal(stats(today).percent,100)
  assert.equal(logTarget(item,'t','2028-03-01',5,today),item)
  assert.equal(logTarget(item,'t',today,-5,today),item)
  item=logTarget(item,'t',today,0,today)
  assert.equal(stats(today).total,.1)
  assert.deepEqual(item.checks,[])
  const file=backup(new MemoryStore())
  file.data.challenges=[item]
  assert.deepEqual(validateWorkspace(file.data).challenges,[item])
  item.targets[0].log['2028-03-04']=1
  assert.throws(()=>validateBackup(file))
})
test('check-ins respect the challenge window, leap day, undo and streaks',()=>{
  const today='2028-03-02'
  assert.equal(challengeStats(row,'2028-02-27').state,'Upcoming')
  assert.equal(checkDay(row,today,'2028-03-01'),row)
  assert.equal(checkDay(row,'2028-03-03','2028-03-04'),row)
  const a=checkDay(row,row.start,today)
  const b=checkDay(a,'2028-02-29',today)
  assert.equal(challengeStats(b,'2028-03-01').current,2)
  assert.equal(challengeStats(b,today).current,0)
  assert.equal(challengeStats(b,today).best,2)
  const c=checkDay(b,today,today)
  assert.equal(challengeStats(c,'2028-03-03').state,'Ended')
  const d=checkDay(c,'2028-03-01',today)
  assert.equal(challengeStats(d,today).state,'Completed')
  assert.deepEqual(checkDay(d,'2028-03-01',today),c)
})
test('new and legacy backups restore cleanly and reject malformed check-ins',()=>{
  const store=new MemoryStore()
  const old=backup(store)
  const file=backup(store)
  file.data.challenges=[row]
  restore(store,file)
  assert.deepEqual(validateWorkspace(backup(store).data).challenges,[row])
  restore(store,old)
  assert.equal(store.getItem('kram.challenges'),null)
  for(const checks of [[row.start,row.start],['2028-03-03'],['bad']]){
    file.data.challenges=[{...row,checks}]
    assert.throws(()=>validateBackup(file))
  }
})
