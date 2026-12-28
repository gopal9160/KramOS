import test from 'node:test'
import assert from 'node:assert/strict'
import {expand,firstDate,deleteScheduled,repeatLabel} from './repeat.mjs'
const series={id:'x',date:'2026-12-18',title:'Read',repeat:[1,3],time:'08:00',deadline:'2026-12-18T09:00'}
const list=rows=>expand(rows,'2026-12-18','2027-01-04')
test('a numeric series ID of zero still supports skipping just one occurrence',()=>{
  const rows=[{...series,id:0}]
  const [first]=list(rows)
  const kept=list(deleteScheduled(rows,first))
  assert.equal(kept.length,list(rows).length-1)
  assert(!kept.some(t=>t.id===first.id))
})
test('custom days, year boundary and inclusive end date',()=>{
  assert.equal(firstDate(series.date,series.repeat),'2026-12-21')
  assert.deepEqual(list([{...series,until:'2026-12-30'}]).map(t=>t.date),['2026-12-21','2026-12-23','2026-12-28','2026-12-30'])
  assert.equal(list([series]).at(-1).deadline,'2027-01-04T09:00')
  assert.equal(repeatLabel([1,2,3,4,5]),'Weekdays')
})
test('move, complete, skip and delete without duplicating instances',()=>{
  const [first,second]=list([series])
  const rows=[series,{...first,date:'2026-12-22'},{...second,done:true}]
  assert.equal(list(rows).length,5)
  assert.equal(list(rows).filter(t=>t.done).length,1)
  const remaining=deleteScheduled(rows,first)
  assert.equal(list(remaining).length,4)
  assert.deepEqual(deleteScheduled(remaining,second,true),[])
})
test('weekly schedule continues into distant months without materializing missed days',()=>{
  assert.equal(expand([series],'2032-02-01','2032-02-29').length,8)
  assert.equal(expand([series],'2026-12-18','2026-12-19',true)[0].date,'2026-12-21')
  assert.equal(expand([series],'2026-12-18','2026-12-19').length,0)
})
