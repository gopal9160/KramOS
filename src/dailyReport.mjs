import {goalOn,termName} from './goalProgress.mjs'
import {dayNames,weekday} from './repeat.mjs'
import parseTweet from 'twitter-text/dist/parseTweet.js'

export const captionSize=text=>parseTweet(text).weightedLength
export const formatDay=day=>new Date(day+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
export const dayNumber=(date,start)=>start&&start<=date?1+Math.round((Date.parse(date)-Date.parse(start))/86400000):null
export const goalLabel=g=>g.achieved?'Achieved':g.percent+'%'

export function dailyProgress({date,today,records,goals,projects,tasks,log,habits}){
  // Saved occurrences have their own IDs. Never expand repeat templates into wins.
  const finished=records.filter(t=>!t.repeat?.length&&t.done&&t.completedOn===date)
    .map(t=>({key:'task/'+t.id,title:t.title,kind:'task'}))
  const targets=[]
  for(const g of goals){
    const status=goalOn(g,date,today)
    if(!status||status.percent===100&&!status.achieved)continue
    targets.push({key:'goal/'+g.id,kind:'goal',title:g.title,term:g.term||'short',...status})
  }
  // Show the current project meter only today. A finished project's last
  // dated task lets us place its achievement on a specific day.
  for(const p of projects){
    if(!p.goal)continue
    const related=tasks.filter(t=>t.project===p.id)
    const completed=related.filter(t=>t.done)
    const reached=related.length>0&&completed.length===related.length
    const latest=completed.reduce((last,t)=>t.completedOn>last?t.completedOn:last,'')
    if(reached?latest!==date:date!==today)continue
    targets.push({key:'project/'+p.id,title:p.goal,kind:'goal',term:p.term||'long',
      percent:reached?100:related.length?Math.min(99,Math.round(100*completed.length/related.length)):0,achieved:reached})
  }
  targets.sort((a,b)=>Number(b.achieved)-Number(a.achieved)||Number(a.term==='long')-Number(b.term==='long'))
  return {date,finished,targets,habits,minutes:log.filter(s=>s.date===date).reduce((sum,s)=>sum+s.minutes,0)}
}

export const targetLine=t=>t.title+' · '+t.total+'/'+t.goal+' (+'+t.amount+', '+t.percent+'%)'

export function reportPages(rows,size){
  const pages=[]
  for(let i=0;i<rows.length;i+=size)pages.push(rows.slice(i,i+size))
  return pages.length?pages:[[]]
}

export function prepareReport(data,style,hidden,measures=[]){
  const include=rows=>rows.filter(r=>!hidden.has(r.key))
  const finished=include(data.finished),targets=include(data.targets)
  const achieved=targets.filter(g=>g.achieved).length
  const number=dayNumber(data.date,style.start)
  const day=number?'Day '+String(number).padStart(2,'0'):''
  const metrics=[['Tasks done',finished.length],['Goals reached',achieved]]
  if(style.focus)metrics.push(['Focus',data.minutes+' min'])
  if(style.habits)metrics.push(['Habit check-ins',data.habits])
  const rows=style.titles?[...measures,...targets,...finished]:[]
  const pages=reportPages(rows,measures.length?5:6)
  return {date:formatDay(data.date),weekday:dayNames[weekday(data.date)],day,metrics,pages,rows,style}
}

export function draftCaption({date,day,metrics,rows,style}){
  const lines=[[day,style.heading.trim()||'Daily progress',date].filter(Boolean).join(' · '),
    metrics.map(([key,n])=>key==='Focus'?n+' focused':n+' '+({
      'Tasks done':n===1?'task done':'tasks done','Goals reached':n===1?'goal reached':'goals reached',
      'Habit check-ins':n===1?'habit check-in':'habit check-ins'
    })[key]).join(' · ')]
  const footer=style.signature.trim()?'\n\n'+style.signature.trim():''
  for(const item of rows){
    if(captionSize(lines.join('\n')+footer)>=276)break
    const text=item.kind==='target'?targetLine(item):item.kind==='task'?'✓ '+item.title:termName(item.term)+' · '+item.title+' ('+goalLabel(item)+')'
    if(captionSize([...lines,text].join('\n')+footer)>280)continue
    lines.push(text)
  }
  return lines.join('\n')+footer
}
