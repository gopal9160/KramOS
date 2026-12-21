import test from 'node:test'
import assert from 'node:assert/strict'
import {journalDate,monthDays,streak} from './journalDates.mjs'

test('journal date controls clamp impossible dates',()=>{
  assert.equal(journalDate(31,4,2026),'2026-04-30')
  assert.equal(journalDate(29,2,2025),'2025-02-28')
  assert.equal(monthDays(2000,2),29)
  assert.equal(monthDays(1900,2),28)
})
test('streak counts distinct consecutive dates through today or yesterday',()=>{
  const entries=['2026-12-29','2026-12-31','2026-12-31','2027-01-01'].map(date=>({date,body:'writing'}))
  assert.equal(streak(entries,'2027-01-01'),2)
  assert.equal(streak(entries,'2027-01-02'),2)
  assert.equal(streak(entries,'2027-01-03'),0)
})
