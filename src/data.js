import { useEffect, useState } from 'react'

let cloud=null
export const store=()=>cloud?.store??localStorage
export const read = key => JSON.parse(store().getItem('kram.'+key) ?? '[]')
export const currentTasks=records=>store().getItem('kram.tasks')===JSON.stringify(records)
export function bindWorkspace(sync){
  cloud=sync
}
export function publishRemote(){
  window.dispatchEvent(new Event('kram-refresh'))
}
export function write(key,value){
  try{
    store().setItem('kram.'+key,JSON.stringify(value))
    cloud?.changed()
    document.getElementById('write-failure')?.remove()
  }catch(error){
    // Journal editors handle failed saves inline and keep the text available.
    if(!['journals','journalDrafts'].includes(key)){
      const warning=document.getElementById('write-failure')||document.createElement('p')
      warning.id='write-failure'
      warning.setAttribute('role','alert')
      warning.textContent='Change not saved. Check browser storage and try again.'
      const dialog=document.querySelector('dialog[open]')
      if(dialog)dialog.prepend(warning)
      else document.body.prepend(warning)
    }
    throw error
  }
}

// The original demo rows had numeric IDs. User-created records have UUIDs.
// Keep edited rows and a recovery copy of the original browser data.
export function migrate(){
  if(localStorage.getItem('kram.schema')) return
  const tasks=read('tasks'), projects=read('projects'), routines=read('routines'), journals=read('journals')
  const history=Object.keys(localStorage).filter(k=>k.startsWith('kram.habits.'))
  const taskTitles=['Build dashboard layout','Solve two binary search problems','Update resume','Review React state','Plan the sprint']
  const names=['Startup Ritual','Read docs','Code daily','Take a break','Solve DSA','Plan tomorrow','Shutdown Ritual']
  const realTasks=tasks.filter(t=>!(Number.isInteger(t.id)&&taskTitles[t.id-1]===t.title&&!t.duration&&!t.time&&!t.deadline))
  const realProjects=projects.filter((p,i)=>!(Number.isInteger(p.id)&&p.name===['KramOS','DSA Practice','Internship Prep'][p.id]&&p.status==='active'&&!p.date&&!realTasks.some(t=>t.project===i)))
  const realHabits=routines.filter(h=>!(Number.isInteger(h.id)&&names[h.id]===h.name&&h.routine===['Morning','Afternoon','Evening'][Math.floor(h.id*3/7)]))
  const realJournals=journals.filter(j=>!(Number.isInteger(j.id)&&['Mon','Tue','Wed'][j.id]===j.title&&!Object.hasOwn(j,'body')&&j.period==='day'))
  if((tasks.length||projects.length||routines.length||journals.length||history.length)&&!localStorage.getItem('kram.beforeCleanup')){
    write('beforeCleanup',{tasks,projects,routines,journals,history:Object.fromEntries(history.map(k=>[k,localStorage.getItem(k)]))})
  }
  write('tasks',realTasks.map(t=>({...t,project:projects[t.project]?.id??null})))
  write('projects',realProjects)
  write('routines',realHabits)
  write('journals',realJournals)
  for(const key of history){
    const done=JSON.parse(localStorage.getItem(key))
    localStorage.setItem(key,JSON.stringify(realHabits.filter(h=>done.includes(h.name)).map(h=>h.id)))
  }
  localStorage.setItem('kram.schema','2')
}

export function useSaved(key,initial=[]) {
  const load=()=>JSON.parse(store().getItem('kram.'+key))??initial
  const [value,set]=useState(load)
  const [loadedKey,setKey]=useState(key)
  // Habit check-ins roll over at local midnight, even with the app left open.
  if(key!==loadedKey){
    setKey(key)
    set(load())
  }
  useEffect(()=>{
    function sync(){
      const raw=store().getItem('kram.'+key)
      set(previous=>JSON.stringify(previous)===raw?previous:JSON.parse(raw)??initial)
    }
    const local=e=>{if(!cloud&&(e.key===null||e.key==='kram.'+key))sync()}
    window.addEventListener('kram-refresh',sync)
    window.addEventListener('storage',local)
    return ()=>{
      window.removeEventListener('kram-refresh',sync)
      window.removeEventListener('storage',local)
    }
  },[key])
  const save=next=>{write(key,next);set(next)}
  return [value,save]
}
export function forgetHabit(id){
  for(const key of Object.keys(store()).filter(k=>k.startsWith('kram.habits.'))){
    const ids=JSON.parse(store().getItem(key))
    if(ids.includes(id)) write(key.slice(5),ids.filter(value=>value!==id))
  }
  publishRemote()
}
