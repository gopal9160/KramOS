import {minutes} from './rescue.mjs'

export const colors={Blue:'#60afe1',Mint:'#71c99a',Coral:'#e59087',Violet:'#b695e6',Gold:'#ebbf60',Orange:'#f58c5b',Teal:'#54c6c9'}
export function eventColor(task){
  if(task.google)return task.googleColor
  return colors[task.color] || (task.meeting?colors.Violet:task.name?colors.Gold:colors.Blue)
}
export function labelTime(n){
  const h=Math.floor(n/60)%24, m=n%60
  return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h>=12?'pm':'am')
}

// Split overnight events at local midnight, retaining one editable task.
export function segments(rows,date,previous){
  const result=[]
  for(const task of rows){
    if(!task.time || (task.date!==date && task.date!==previous))continue
    const offset=minutes(task.time)-(task.date===date?0:1440)
    const start=Math.max(0,offset),end=Math.min(1440,offset+Number(task.duration||30))
    if(end>start)result.push({task,start,end,offset})
  }
  return result.sort((a,b)=>a.start-b.start||b.end-a.end)
}

// Allocate parallel lanes only within a group of overlapping events.
export function layout(events){
  const result=[]
  let group=[],ends=[]
  for(const event of events){
    if(ends.every(end=>end<=event.start)){group=[];ends=[]}
    let lane=ends.findIndex(end=>end<=event.start)
    if(lane<0)lane=ends.length
    ends[lane]=event.end
    const block={...event,lane,columns:ends.length}
    group.push(block)
    for(const member of group)member.columns=ends.length
    result.push(block)
  }
  return result
}
