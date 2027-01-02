export const termName=term=>term==='long'?'Long-term':'Short-term'
export const progressOf=goal=>goal.done?100:Math.min(99,Math.max(0,Number(goal.progress)||0))

// Dated snapshots let yesterday's report survive today's progress changes.
// Store only the final value for each day. Never invent dates for old wins.
export function updateGoal(goal,value,date){
  const percent=Math.max(0,Math.min(100,Math.round(Number(value)||0)))
  const done=percent===100
  const progressLog={...goal.progressLog}
  if(!Object.keys(progressLog).length&&goal.completedOn)progressLog[goal.completedOn]=100
  if((!goal.done&&!Object.keys(progressLog).length)||percent!==progressOf(goal))progressLog[date]=percent
  const resumeProgress=done?(goal.done?goal.resumeProgress:progressOf(goal)):undefined
  return {...goal,term:goal.term==='long'?'long':'short',done,progress:percent,resumeProgress,
    completedOn:done?(goal.done?goal.completedOn:date):null,progressLog}
}

export function toggleGoal(goal,date){
  return updateGoal(goal,goal.done?goal.resumeProgress||0:100,date)
}

export function goalOn(goal,date,today){
  const log=goal.progressLog||{}
  const recorded=Object.keys(log).filter(day=>day<=date).sort().at(-1)
  if(recorded)return {percent:log[recorded],achieved:recorded===date&&log[recorded]===100}
  if(goal.done&&goal.completedOn===date)return {percent:100,achieved:true}
  if(date===today&&!goal.done)return {percent:progressOf(goal),achieved:false}
  return null
}
