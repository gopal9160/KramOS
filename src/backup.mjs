const lists=['tasks','projects','goals','routines','journals','journalDrafts','notes','focusLog','challenges']
const history=/^habits\.(Sun|Mon|Tue|Wed|Thu|Fri|Sat) [A-Z][a-z]{2} \d\d \d{4}$/
const validId=id=>Number.isSafeInteger(id)||(typeof id==='string'&&id.trim().length>0)
const date=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().startsWith(value)
const text=value=>typeof value==='string'
const percentage=value=>Number.isInteger(value)&&value>=0&&value<=100
const time=value=>text(value)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const deadline=value=>text(value)&&date(value.slice(0,10))&&
  (value.length===10||value[10]==='T'&&time(value.slice(11)))
const list=(value,test)=>Array.isArray(value)&&value.every(test)
const checklist=item=>item&&validId(item.id)&&text(item.title)
const amount=n=>Number.isFinite(n)&&n>0&&n<=9999999&&Math.round(n*100)/100===n
function validTargets(row){
  if(row.targets===undefined)return true
  return list(row.targets,t=>checklist(t)&&!!t.title.trim()&&amount(t.goal)&&
    (t.tracking===undefined||['tasks','hours','minutes','sessions','manual'].includes(t.tracking))&&
    (t.linkedOnly===undefined||typeof t.linkedOnly==='boolean')&&
    t.log&&typeof t.log==='object'&&!Array.isArray(t.log)&&
    Object.entries(t.log).every(([d,n])=>date(d)&&d>=row.start&&
      Date.parse(d)-Date.parse(row.start)<row.days*86400000&&amount(n)))&&
    new Set(row.targets.map(t=>String(t.id))).size===row.targets.length
}

function validRow(key,row,existingWorkspace){
  if(!row||!validId(row.id))return false
  for(const field of ['title','name','date','time','deadline','color','priority','until','goal','body','status','area','originalDate','completedOn']){
    if(row[field]!=null&&!text(row[field]))return false
  }
  if(row.date&&!date(row.date))return false
  if((key==='tasks'||key==='focusLog')&&row.targetLinks!==undefined&&!list(row.targetLinks,text))return false
  if(key==='challenges')return text(row.title)&&!!row.title.trim()&&date(row.start)&&
    Number.isInteger(row.days)&&row.days>=1&&row.days<=365&&
    list(row.checks,d=>date(d)&&d>=row.start&&Date.parse(d)-Date.parse(row.start)<row.days*86400000)&&
    new Set(row.checks).size===row.checks.length&&validTargets(row)
  if((key==='goals'||key==='projects')&&row.term!=null&&!['short','long'].includes(row.term))return false
  if(key==='goals'){
    if(row.completedOn&&!date(row.completedOn)||row.progress!=null&&!percentage(row.progress))return false
    if(row.resumeProgress!=null&&(!percentage(row.resumeProgress)||row.resumeProgress===100))return false
    const log=row.progressLog
    if(log!=null&&(typeof log!=='object'||Array.isArray(log)||
      !Object.entries(log).every(([day,value])=>date(day)&&percentage(value))))return false
  }
  if(key==='focusLog')return date(row.date)&&Number.isFinite(row.minutes)&&row.minutes>0
  if(key==='routines')return text(row.name)&&['Morning','Afternoon','Evening'].includes(row.routine)&&
    Number.isInteger(row.icon)&&row.icon>=0&&row.icon<7
  if(key==='projects')return text(row.name)&&(!row.goal||text(row.goal))&&
    (!row.milestones||list(row.milestones,checklist))
  if(row.body!=null&&!text(row.body))return false
  if(key==='journals'||key==='journalDrafts')return (row.title==null||text(row.title))&&
    ['day','week','month','quarter','year'].includes(row.period)
  if(!text(row.title))return false
  if(key!=='tasks')return true
  // Keep older accounts readable. Apply stricter checks before a file replaces live data.
  if(!existingWorkspace){
    if(row.deadline&&!deadline(row.deadline))return false
    if(row.duration!=null&&(!Number.isInteger(row.duration)||row.duration<1||row.duration>1440))return false
    if(row.originalDate&&!date(row.originalDate)||row.completedOn&&!date(row.completedOn))return false
    if(row.seriesId!=null&&!validId(row.seriesId))return false
  }
  return (row.repeat==null||(date(row.date)&&list(row.repeat,n=>Number.isInteger(n)&&n>=0&&n<=6)))&&
    (!row.until||date(row.until))&&(row.skipped===undefined||list(row.skipped,date))&&
    (!row.deadline||date(row.deadline.slice(0,10)))&&
    (!row.time||time(row.time))&&
    (!row.duration||Number.isFinite(row.duration))&&
    (!row.dependsOn||list(row.dependsOn,validId))&&(!row.subtasks||list(row.subtasks,checklist))
}

export function validateBackup(file,{existingWorkspace=false}={}){
  if(file?.format!=='KramOS'||file.version!==1||!file.data)throw Error('Choose a KramOS backup file.')
  const {data}=file
  for(const key of lists){
    if(key==='challenges'&&!Object.hasOwn(data,key))continue
    if(!list(data[key],row=>validRow(key,row,existingWorkspace))||new Set(data[key].map(row=>String(row.id))).size!==data[key].length)
      throw Error('Invalid '+key+' in backup.')
  }
  for(const [key,value] of Object.entries(data)){
    if(lists.includes(key))continue
    if(key==='profile'&&text(value)&&value.trim())continue
    if(history.test(key)&&list(value,validId))continue
    throw Error('Unrecognized or invalid backup data.')
  }
  return data
}

export function backup(storage){
  const data={}
  for(const key of lists)data[key]=JSON.parse(storage.getItem('kram.'+key)??'[]')
  if(!data.challenges.length)delete data.challenges
  for(const key of Object.keys(storage)){
    if(!key.startsWith('kram.'))continue
    const name=key.slice(5)
    if(name==='profile'||history.test(name))data[name]=JSON.parse(storage.getItem(key))
  }
  return {format:'KramOS',version:1,created:new Date().toISOString(),data}
}

export function restore(storage,file){
  const data=validateBackup(file)
  const keys=new Set([...Object.keys(backup(storage).data),...Object.keys(data),'focusSession'])
  const before=[...keys].map(key=>['kram.'+key,storage.getItem('kram.'+key)])
  function clear(){for(const [key] of before)storage.removeItem(key)}
  try{
    clear()
    for(const [key,value] of Object.entries(data))storage.setItem('kram.'+key,JSON.stringify(value))
  }catch(error){
    clear()
    for(const [key,value] of before)if(value!==null)storage.setItem(key,value)
    throw error
  }
}
