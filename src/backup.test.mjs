import test from 'node:test'
import assert from 'node:assert/strict'
import {backup,restore,validateBackup} from './backup.mjs'
import {validateWorkspace} from './cloudData.mjs'

class Store{
  getItem(key){return this[key]??null}
  setItem(key,value){
    if(value.length>1024)throw Error('quota')
    this[key]=value
  }
  removeItem(key){delete this[key]}
}
function fixture(){
  const s=new Store()
  s.setItem('kram.tasks',JSON.stringify([{id:'abc',title:'Review',repeat:[1],date:'2026-12-14'}]))
  s.setItem('kram.habits.Mon Dec 14 2026','[1]')
  s.setItem('kram.journalDrafts','[{"id":2,"period":"week","body":"Hello"}]')
  s.setItem('kram.profile','"Alex"')
  s.setItem('kram.schema','2')
  s.setItem('unrelated','untouched')
  return s
}
test('round trip preserves series, draft and history, excluding unrelated data and active timers',()=>{
  const original=backup(fixture())
  const store=new Store()
  store.setItem('unrelated','keep')
  store.setItem('kram.habits.Tue Dec 15 2026','[9]')
  store.setItem('kram.focusSession','{}')
  restore(store,original)
  assert.deepEqual(backup(store).data,original.data)
  assert.equal(store.getItem('kram.focusSession'),null)
  assert.equal(store.getItem('unrelated'),'keep')
})
test('reject corrupt and unexpected data before any writes',()=>{
  const s=fixture()
  for(const changes of [{extras:1},{routines:[{}]},{notes:null},{profile:''},{tasks:[{id:1,title:'Review',date:'2025-02-29'}]},
    {goals:[{id:'a',title:'Study',progressLog:{'2027-01-01':120}}]},
    {goals:[{id:'b',title:'Study',progressLog:{'2027-02-30':80}}]},
    {tasks:[{id:'1',title:'Review',repeat:[-1],date:'2025-02-28'}]}]){
    const file=backup(s)
    Object.assign(file.data,changes)
    assert.throws(()=>restore(s,file))
    assert.deepEqual(s,fixture())
  }
  assert.throws(()=>validateBackup({version:2}))
})
test('quota failure rolls back the whole workspace',()=>{
  const s=fixture(),file=backup(s)
  file.data.tasks=[]
  file.data.notes=[{id:'1',title:'long',body:'a'.repeat(1025)}]
  assert.throws(()=>restore(s,file),/quota/)
  assert.deepEqual(s,fixture())
})
test('older cloud workspaces can still load after tightening file imports',()=>{
  const {data}=backup(fixture())
  data.tasks[0].duration=0
  assert.equal(validateWorkspace(data),data)
})
test('invalid schedule data cannot replace a workspace or break planning',()=>{
  const store=fixture()
  for(const fields of [{deadline:'2027-01-22T29:00'},{deadline:'2027-01-22abc'},
    {duration:-10},{duration:1441},{duration:1.5},{originalDate:'2027-02-29'},{seriesId:{}}]){
    const file=backup(store)
    file.data.tasks=[{id:'test',title:'Review',...fields}]
    assert.throws(()=>restore(store,file))
    assert.deepEqual(store,fixture())
  }
})
