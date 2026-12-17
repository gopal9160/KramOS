import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,segments,labelTime} from './schedule.mjs'

test('overnight tasks remain one record across two days',()=>{
  const task={date:'2026-12-31',time:'23:30',duration:90}
  assert.deepEqual(segments([task],task.date,'2026-12-30'),[{task,start:1410,end:1440,offset:1410}])
  assert.deepEqual(segments([task],'2027-01-01',task.date),[{task,start:0,end:60,offset:-30}])
  assert.equal(labelTime(1440),'12am')
})
test('overlap uses parallel lanes and releases them at exact boundaries',()=>{
  const events=[{start:0,end:60},{start:15,end:30},{start:30,end:45},{start:60,end:90}]
  assert.deepEqual(layout(events).map(e=>[e.lane,e.columns]),[[0,2],[1,2],[1,2],[0,1]])
})
