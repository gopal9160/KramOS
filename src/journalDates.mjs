import {plusDays} from './repeat.mjs'

export const monthDays=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate()
export function journalDate(day,month,year){
  const pad=n=>String(n).padStart(2,'0')
  return year+'-'+pad(month)+'-'+pad(Math.min(day,monthDays(year,month)))
}
export function streak(entries,today){
  const dates=new Set(entries.filter(e=>e.body?.trim()||e.title?.trim()).map(e=>e.date))
  let date=dates.has(today)?today:plusDays(today,-1)
  let count=0
  while(dates.has(date)){
    count++
    date=plusDays(date,-1)
  }
  return count
}
