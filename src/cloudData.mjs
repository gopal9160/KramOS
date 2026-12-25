import {backup,validateBackup} from './backup.mjs'

export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
export const hasWork=data=>Object.values(data).some(value=>Array.isArray(value)?value.length>0:!!value)

export function validateWorkspace(data){
  const {focusSession,...rest}=data
  validateBackup({format:'KramOS',version:1,data:rest})
  if(focusSession!=null){
    const {id,title,minutes,end,seconds}=focusSession
    if(typeof id!=='string'||typeof title!=='string'||!Number.isFinite(minutes)||minutes<=0||
      (end==null?!Number.isFinite(seconds):!Number.isFinite(end)||!Number.isFinite(new Date(end).getTime())))
      throw Error('Invalid timer')
  }
  return data
}

export function snapshot(store){
  const data=backup(store).data
  const timer=JSON.parse(store.getItem('kram.focusSession'))
  if(timer)data.focusSession=timer
  return data
}

// A cloud workspace never shares the guest browser's storage namespace.
export class MemoryStore{
  getItem(key){return this[key]??null}
  setItem(key,value){this[key]=value}
  removeItem(key){delete this[key]}
  replace(data){
    for(const key of Object.keys(this))delete this[key]
    for(const [name,value] of Object.entries(data))this['kram.'+name]=JSON.stringify(value)
  }
}

// A missing record is a deletion. Never resurrect it just because another
// device still has a copy. Conflicting edits require an explicit choice.
export function mergeWork(base,local,remote,prefer='local'){
  const conflicts=[]
  function choose(old,mine,theirs,key){
    if(equal(old,mine))return theirs
    if(equal(old,theirs)||equal(mine,theirs))return mine
    conflicts.push(key)
    return prefer==='local'?mine:theirs
  }
  const data={}
  for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
    const old=base[key],mine=local[key],theirs=remote[key]
    if(key.startsWith('habits.')){
      const ids=new Set([...(mine||[]),...(theirs||[])])
      data[key]=[...ids].filter(id=>choose(old?.includes(id)??false,mine?.includes(id)??false,theirs?.includes(id)??false,key))
    }else if(Array.isArray(mine)&&Array.isArray(theirs)){
      const byId=items=>new Map((items||[]).map(row=>[String(row.id),row]))
      const before=byId(old),left=byId(mine),right=byId(theirs)
      const ids=new Set([...left.keys(),...right.keys()])
      data[key]=[...ids].map(id=>choose(before.get(id),left.get(id),right.get(id),key)).filter(Boolean)
    }else{
      const value=choose(old,mine,theirs,key)
      if(value!==undefined)data[key]=value
    }
  }
  return {data,conflicts}
}
