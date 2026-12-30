import {plusDays} from './repeat.mjs'
import {clock,minutes} from './rescue.mjs'

const palette=[null,'#7986cb','#33b679','#8e24aa','#e67c73','#f6c026','#f5511d','#039be5','#616161','#3f51b5','#0b8043','#d60000']
const wallTime=d=>d.getHours()*60+d.getMinutes()

// An all-day date floats with the calendar. A timed event is an instant and
// must first be converted to the device's local time, including DST changes.
export function googleRows(events,from,to){
  const rows=[]
  for(const e of events){
    const start=new Date(e.start),end=new Date(e.end)
    if(!(end>start))continue
    const color=palette[Number(e.colorId)]||(/^#[a-f0-9]{6}$/i.test(e.background)?e.background:'#60afe1')
    for(let date=from;date<=to;date=plusDays(date,1)){
      let a=0,b=1440
      if(e.allDay){
        if(date<e.start||date>=e.end)continue
      }else{
        const midnight=new Date(date+'T00:00:00')
        const next=new Date(plusDays(date,1)+'T00:00:00')
        if(end<=midnight||start>=next)continue
        if(start>midnight)a=wallTime(start)
        if(end<next)b=wallTime(end)+(end.getSeconds()||end.getMilliseconds()?1:0)
        if(b<=a)b=Math.min(1440,a+Math.ceil((end-start)/60000))
      }
      rows.push({id:'google:'+e.id+'@'+date,date,google:true,title:e.title,calendar:e.calendar,
        remote:e.remoteId?{id:e.remoteId,etag:e.etag,allDay:e.allDay,start:e.start,end:e.end}:null,
        link:e.link,recurring:e.recurring,busy:e.busy,googleColor:color,
        time:e.allDay?'':clock(a),duration:b-a})
    }
  }
  return rows
}

export function reservations(rows){
  return rows.filter(t=>t.busy).map(t=>{
    const start=t.time?minutes(t.time):0
    return {start,end:start+t.duration,title:t.title}
  })
}

export function googleInk(color){
  const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
    const v=parseInt(hex,16)/255
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b>.179?'#050807':'#fff'
}
