import test from 'node:test'
import assert from 'node:assert/strict'
import {parseTask} from './quick.mjs'

test('trailing phrases can be combined',()=>{
  assert.deepEqual(parseTask('Read tomorrow at 6pm for 45m'),{title:'Read',day:'tomorrow',time:'18:00',duration:45})
  assert.deepEqual(parseTask('Call at 12:15 am today'),{title:'Call',time:'00:15',day:'today'})
  assert.equal(parseTask('Lunch 12pm').time,'12:00')
  assert.equal(parseTask('Study at 18:05').time,'18:05')
})
test('invalid or embedded times stay in the title',()=>{
  for(const title of ['Read 25:00','Meet 13pm','Fix 10:00 parsing','Tomorrow','Read 0m']){
    assert.deepEqual(parseTask(title),{title})
  }
})
