import {createHash,randomBytes} from 'node:crypto'
import {deleteScheduled,expand,firstDate,plusDays} from '../src/repeat.mjs'
import {fitsSync} from '../src/cloudData.mjs'

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const days=['SU','MO','TU','WE','TH','FR','SA']
const colors={Blue:'7',Mint:'2',Coral:'4',Violet:'3',Gold:'5',Orange:'6',Teal:'10'}
const day=86400000
const unsupported=()=>Object.assign(Error('Unsupported calendar event'),{calendarStatus:'unsupported'})
export const canEdit=e=>!!e.etag&&(!e.eventType||e.eventType==='default')&&!e.locked&&
  !e.attendeesOmitted&&!e.attendees?.some(a=>!a.self)&&(!e.organizer||e.organizer.self===true)&&!e.guestsCanModify

function wallTime(ms,zone){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms)
  const p=Object.fromEntries(parts.map(({type,value})=>[type,value]))
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute
}

// KramOS stores wall times. Keep the zone chosen at opt-in across devices.
// Never silently shift a time that does not exist during a DST transition.
function instant(date,time,zone){
  const wall=date+'T'+time,target=Date.parse(wall+'Z')
  let ms=target
  for(let n=0;n<3;n++){
    const local=wallTime(ms,zone)
    if(local===wall)return ms
    ms+=target-Date.parse(local+'Z')
  }
  throw unsupported()
}

const compact=date=>date.replace(/[-:]/g,'')
const digits=s=>s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)
const colorOf=t=>Object.hasOwn(colors,t.color)?colors[t.color]:t.meeting?'3':'7'
const sameSlot=(a,b)=>a.title===b.title&&a.date===b.originalDate&&(a.time||'')===(b.time||'')&&
  (!a.time||(a.duration||30)===(b.duration||30))&&colorOf(a)===colorOf(b)

// Only schedule fields cross the boundary. Completion, notes, dependencies,
// checklist changes and other workspace edits never trigger an export.
function projections(tasks,links={}){
  const result=new Map(),exceptions=new Map()
  const series=new Map(tasks.filter(t=>t.repeat?.length).map(t=>[t.id,t]))
  for(const t of tasks){
    const parent=series.get(t.seriesId)
    if(parent&&t.originalDate&&!links[hash(String(t.id))]?.parent){
      if(sameSlot(parent,t))continue
      if(!exceptions.has(parent.id))exceptions.set(parent.id,[])
      exceptions.get(parent.id).push(t.originalDate)
    }
    if(!t.date)continue
    const repeat=[...new Set(t.repeat||[])].sort()
    const slot={title:t.title,date:repeat.length?firstDate(t.date,repeat):t.date,
      time:t.time||'',duration:t.time?t.duration||30:0,color:colorOf(t),repeat,until:repeat.length?t.until||'':''}
    result.set(hash(String(t.id)),{task:t,slot,base:hash(slot)})
  }
  for(const row of result.values()){
    const {task,slot}=row
    if(slot.repeat.length)slot.except=[...new Set([...(task.skipped||[]),...(exceptions.get(task.id)||[])])].sort()
    row.sig=hash(slot)
  }
  return result
}

export function initialMirror(tasks,zone){
  const ignored={}
  for(const [key,row] of projections(tasks))ignored[key]=row.base
  return {zone,tag:randomBytes(16).toString('hex'),ignored,links:{},generation:{}}
}

function eventFields(s,zone){
  const summary=s.title,colorId=s.color
  let start,end,recurrence=[]
  if(s.time){
    if(!(s.duration>0&&s.duration<=1440))throw unsupported()
    const ms=instant(s.date,s.time,zone)
    start={dateTime:new Date(ms).toISOString(),timeZone:zone}
    end={dateTime:new Date(ms+s.duration*60000).toISOString(),timeZone:zone}
  }else{
    start={date:s.date}
    end={date:plusDays(s.date,1)}
  }
  if(s.repeat.length){
    let rule='RRULE:FREQ=WEEKLY;BYDAY='+s.repeat.map(i=>days[i]).join(',')
    if(s.until){
      const until=s.time?new Date(instant(s.until,s.time,zone)).toISOString().replace('.000',''):s.until
      rule+=';UNTIL='+compact(until)
    }
    recurrence=[rule,...s.except.map(d=>s.time?
      'EXDATE;TZID='+zone+':'+compact(d+'T'+s.time)+'00':'EXDATE;VALUE=DATE:'+compact(d))]
  }
  return {summary,start,end,colorId,recurrence}
}

const stamp=d=>d.date||new Date(d.dateTime).toISOString()
const signature=e=>hash([e.summary,stamp(e.start),stamp(e.end),e.colorId||'',e.recurrence||[]])

// Preserve Google-only fields such as reminders, descriptions and location.
function patchFields(fields,event){
  const changes={}
  for(const key of ['summary','colorId'])if(fields[key]!==event[key])changes[key]=fields[key]
  if(stamp(fields.start)!==stamp(event.start)||stamp(fields.end)!==stamp(event.end)){
    changes.start=fields.start
    changes.end=fields.end
    if(!!fields.start.date!==!!event.start.date){
      const clear=fields.start.date?{dateTime:null,timeZone:null}:{date:null}
      Object.assign(changes.start,clear)
      Object.assign(changes.end,clear)
    }
  }
  if(JSON.stringify(fields.recurrence)!==JSON.stringify(event.recurrence||[]))changes.recurrence=fields.recurrence
  return changes
}

function fromGoogle(task,e,zone,link){
  if(!e.summary?.trim())throw unsupported()
  const next={...task,title:e.summary}
  if(e.start.date){
    if(Date.parse(e.end.date)-Date.parse(e.start.date)!==day)throw unsupported()
    next.date=e.start.date
    next.time=''
    next.meeting=false
    next.fixed=false
  }else{
    const local=wallTime(Date.parse(e.start.dateTime),zone)
    next.date=local.slice(0,10)
    next.time=local.slice(11)
    next.duration=(Date.parse(e.end.dateTime)-Date.parse(e.start.dateTime))/60000
    if(!Number.isInteger(next.duration)||next.duration<=0||next.duration>1440)throw unsupported()
  }
  const color=Object.keys(colors).find(k=>colors[k]===e.colorId)
  if(color&&colorOf(task)!==e.colorId)next.color=color
  if(hash(e.recurrence||[])!==link.rule){
    const rules=e.recurrence||[]
    if(rules.length!==1||!rules[0].startsWith('RRULE:'))throw unsupported()
    const rule=Object.fromEntries(rules[0].slice(6).split(';').map(pair=>pair.split('=')))
    if(rule.FREQ!=='WEEKLY'||!rule.BYDAY||Object.keys(rule).some(k=>!['FREQ','BYDAY','UNTIL','WKST'].includes(k)))throw unsupported()
    next.repeat=rule.BYDAY.split(',').map(d=>days.indexOf(d)).sort()
    if(next.repeat.includes(-1))throw unsupported()
    next.until=''
    if(rule.UNTIL){
      const date=digits(rule.UNTIL)
      next.until=rule.UNTIL.length===8?date:wallTime(Date.parse(date+'T'+rule.UNTIL.slice(9,11)+':'+rule.UNTIL.slice(11,13)+'Z'),zone).slice(0,10)
    }
  }
  return next
}

// Compare both sides to the last successful pair. A lease serializes devices,
// deterministic event IDs survive a lost insert response, and Google checks
// If-Match on every edit and delete. Only a confirmed removal removes a task.
export async function reconcile({owner,workspace,state,google,choice}){
  const {revision,data}=await workspace(owner,-1)
  let tasks=data.tasks
  const {tag,zone,ignored,links,generation}=state
  const rows=projections(tasks,links)
  const pending=[...rows.keys()].filter(k=>!links[k]&&ignored[k]!==rows.get(k).base)
  for(const key of Object.keys(ignored))if(!rows.has(key))delete ignored[key]
  const keys=[...new Set([...Object.keys(links),...pending])]
  if(!keys.length)return {}
  const remote=new Map((await google.list(tag)).map(e=>[e.id,e]))
  let count=0,more=false,conflict,blocked=false,wrote=false
  // Google returns changed instances alongside a series. Keep the original
  // occurrence identity, even when its new start belongs to a different day.
  const parents=new Map(Object.entries(links).map(([key,link])=>[link.id,key]))
  for(const e of remote.values()){
    if(!e.recurringEventId||!e.originalStartTime)continue
    const parent=parents.get(e.recurringEventId),series=rows.get(parent)
    if(!series?.task.repeat?.length||series.sig!==links[parent].local)continue
    const date=e.originalStartTime.date||wallTime(Date.parse(e.originalStartTime.dateTime),zone).slice(0,10)
    const id=series.task.id+'@'+date,key=hash(id)
    if(links[key]||rows.has(key)||series.task.skipped?.includes(date))continue
    const item=tasks.find(t=>t.id===id)||expand([series.task],date,date)[0]
    if(!item)continue
    if(e.status==='cancelled'){
      tasks=deleteScheduled(tasks,item)
      series.task=tasks.find(t=>t.id===series.task.id)
      series.sig=links[parent].local=projections(tasks,links).get(parent).sig
      continue
    }
    if(!canEdit(e)||e.extendedProperties?.private?.kramosSync!==tag){blocked=true;continue}
    try{
      const rule=hash([]),next=fromGoogle(item,e,zone,{rule})
      tasks=[...tasks.filter(t=>t.id!==id),next]
      links[key]={id:e.id,parent,remote:signature(e),rule}
      links[key].local=projections(tasks,links).get(key).sig
    }catch(error){
      if(error.calendarStatus!=='unsupported')throw error
      blocked=true
    }
  }
  const removed=key=>{
    delete links[key]
    generation[key]=(generation[key]||0)+1
  }
  for(const key of keys){
    const row=rows.get(key),link=links[key]
    const id=link?.id||hash([tag,key,generation[key]||0])
    let event=remote.get(id)
    try{
      if(!event&&link)event=await google.get(id)
      if(event?.status==='cancelled')event=null
      if(event){
        const meta=event.extendedProperties?.private
        if(!canEdit(event)||meta?.kramosSync!==tag||meta.kramosTask!==(link?.parent||key))throw unsupported()
      }
      const localChanged=!link||row?.sig!==link.local
      const remoteChanged=!!link&&(!event||signature(event)!==link.remote)
      if(!localChanged&&!remoteChanged)continue
      if(!row&&!event){removed(key);continue}
      const fields=row&&eventFields(row.slot,zone)
      const same=row&&event&&signature(fields)===signature(event)
      let pull=remoteChanged&&!localChanged
      if(!same&&((localChanged&&remoteChanged)||(!link&&event))){
        const token=hash([key,row?.sig,event?.etag,link?.remote])
        if(choice?.token!==token||!['google','local'].includes(choice.keep)){
          const local=row?.slot
          const when=event&&(event.start.date||wallTime(Date.parse(event.start.dateTime),zone).replace('T',' '))
          conflict??={token,local:local?[local.title,local.date,local.time].join(' ').trim():null,
            google:event?(event.summary||'Untitled')+' '+when:null}
          continue
        }
        pull=choice.keep==='google'
        if(pull&&!row){removed(key);continue}
      }
      if(!same&&pull){
        if(!event){
          tasks=deleteScheduled(tasks,row.task,!!row.task.repeat?.length)
          removed(key)
          continue
        }
        const next=fromGoogle(row.task,event,zone,link||{})
        tasks=tasks.map(t=>t.id===next.id?next:t)
        row.sig=projections(tasks,links).get(key)?.sig
      }else if(!same){
        if(++count>6){more=true;continue}
        if(!row){
          await google.remove(id,event.etag)
          removed(key)
          wrote=true
          continue
        }
        if(!event){
          if(link)removed(key)
          const newId=hash([tag,key,generation[key]||0])
          event=await google.insert({...fields,id:newId,extendedProperties:{private:{kramosSync:tag,kramosTask:key}}})
        }else{
          event=await google.patch(id,event.etag,patchFields(fields,event))
        }
        wrote=true
      }
      delete ignored[key]
      links[key]={id:event.id,parent:event.recurringEventId?link?.parent:undefined,
        local:row.sig,remote:signature(event),rule:hash(event.recurrence||[])}
    }catch(error){
      if(error.calendarStatus!=='unsupported')throw error
      blocked=true
    }
  }
  const changed=tasks!==data.tasks
  if(changed){
    const next={...data,tasks}
    if(!fitsSync(next,owner,revision))throw unsupported()
    if(!(await workspace(owner,revision,next)).saved)throw Object.assign(Error('Workspace changed'),{calendarStatus:'retry'})
  }
  return {changed,wrote,more,conflict,blocked}
}
