export const stages=['To do','In progress','Done']
export const stageOf=t=>t.done?'Done':t.started?'In progress':'To do'

export function blockers(task,tasks){
  return tasks.filter(t=>task.dependsOn?.includes(t.id)&&!t.done)
}

// Traverse the proposed prerequisites. Reaching the edited task closes a cycle.
export function createsCycle(tasks,id,dependencies){
  const edges=new Map(tasks.map(t=>[t.id,t.dependsOn||[]]))
  const pending=[...dependencies], seen=new Set()
  while(pending.length){
    const next=pending.pop()
    if(next===id) return true
    if(seen.has(next)) continue
    seen.add(next)
    pending.push(...(edges.get(next)||[]))
  }
  return false
}

export function movementError(task,stage,tasks){
  if(stage!=='To do'){
    const waiting=blockers(task,tasks)
    if(waiting.length) return 'Finish first — '+waiting.map(t=>t.title).join(', ')
  }
  if(stage==='Done' && task.subtasks?.some(s=>!s.done)) return 'Finish the remaining subtasks before marking this task done.'
  if(stage!=='Done'){
    const active=tasks.find(t=>t.dependsOn?.includes(task.id)&&stageOf(t)!=='To do')
    if(active) return 'Move “'+active.title+'” back to To do before reopening this task.'
  }
  return ''
}

export function withStage(task,stage){
  return {...task,done:stage==='Done',started:stage==='In progress'}
}

export function removeTask(tasks,id){
  return tasks.filter(t=>t.id!==id).map(t=>t.dependsOn?.includes(id)
    ? {...t,dependsOn:t.dependsOn.filter(dep=>dep!==id)} : t)
}
