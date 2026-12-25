// Only consume complete scheduling phrases at the end of a new task.
export function parseTask(input) {
  let title=input.trim()
  const fields={}
  while(title){
    const length=title.match(/\s+(?:for\s+)?(\d{1,4})\s*(m|min|mins|minutes?|h|hr|hrs|hours?)$/i)
    const time=title.match(/\s+(?:at\s+)?(?:(\d{1,2})(?::(\d\d))?\s*(am|pm)|(\d{1,2}):(\d\d))$/i)
    const day=title.match(/\s+(today|tomorrow|tmr)$/i)
    const priority=title.match(/\s+!([123])$/)
    if(priority&&!fields.priority){
      fields.priority='P'+priority[1]
      title=title.slice(0,priority.index)
    } else if(length && !fields.duration){
      const n=Number(length[1])*(/^h/i.test(length[2])?60:1)
      if(n<1||n>1440) break
      fields.duration=n
      title=title.slice(0,length.index)
    } else if(time && !fields.time){
      let hour=Number(time[1]??time[4])
      const minute=Number(time[2]??time[5]??0)
      if(minute>59 || (time[3]?hour<1||hour>12:hour>23)) break
      if(time[3]) hour=hour%12+(/pm/i.test(time[3])?12:0)
      fields.time=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')
      title=title.slice(0,time.index)
    } else if(day && !fields.day){
      fields.day=day[1].toLowerCase()==='today'?'today':'tomorrow'
      title=title.slice(0,day.index)
    } else break
    title=title.trimEnd()
  }
  return {title,...fields}
}
