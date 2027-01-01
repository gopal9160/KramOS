import React,{useState} from 'react'
import {Download,Upload,ArrowUpRight,Plus,Search} from 'lucide-react'
import {Button} from './ui'
import {backup,restore,validateBackup} from './backup.mjs'
import {entryTitle} from './Journal'
import {useAccount} from './accountState'
import {store,publishRemote} from './data'
import {fitsSync} from './cloudData.mjs'

export function WorkspaceSearch({collections,pages,edit,close,today,menu}){
  const [query,change]=useState('')
  const term=query.trim().toLowerCase()
  const matches=value=>value.toLowerCase().includes(term)
  const results=[]
  for(const [route,[label,Icon]] of Object.entries(pages)){
    if(matches(label))results.push({label,Icon,kind:'Page',open:()=>{close();location.hash=route}})
  }
  if(!menu){
    for(const [kind,rows] of Object.entries(collections)){
      if(!term)continue
      for(const row of rows){
        const label=kind==='Journal'?entryTitle(row):row.title||row.name
        if(matches([label,row.body,row.goal,row.date].join(' '))){
          results.push({kind,label,Icon:ArrowUpRight,date:row.date,open:()=>edit(kind,row)})
        }
      }
    }
    if(term)results.push({kind:'Task',label:'Add “'+query.trim()+'”',Icon:Plus,open:()=>edit('Task',{title:query.trim(),date:today})})
  }
  const [index,select]=useState(0)
  const current=Math.min(index,results.length-1)
  function keydown(event){
    if(event.key==='Enter'&&!event.nativeEvent.isComposing){
      event.preventDefault()
      results[current]?.open()
    }else if(['ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault()
      const next=(current+(event.key==='ArrowDown'?1:-1)+results.length)%results.length
      select(next)
      document.getElementById('result-'+next)?.scrollIntoView({block:'nearest'})
    }
  }
  return <div className="finder">
    {!menu&&<label><Search/><input aria-label="Search workspace" type="search" autoFocus placeholder="Search work, journal or pages"
      value={query} onChange={e=>{change(e.target.value);select(0)}} onKeyDown={keydown}/></label>}
    <div className="matches">
      {results.map(({label,Icon,kind,date,open},i)=><button key={i} id={'result-'+i}
        className={!menu&&i===current?'selected':''} onClick={open}>
        <Icon/><span>{label}</span>{!menu&&<small>{kind}{date?' · '+date:''}</small>}
      </button>)}
    </div>
  </div>
}

export function download(file){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:'application/json'}))
  link.download='KramOS-'+file.created.replaceAll(':','-')+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

export function Backups(){
  const {sync,user,calendarSync}=useAccount()
  const [pending,review]=useState(null)
  const [message,report]=useState('')
  async function load(event){
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    review(null)
    report('')
    try{
      if(file.size>12*1024*1024)throw Error()
      const parsed=JSON.parse(await file.text())
      validateBackup(parsed)
      if(sync&&!fitsSync(parsed.data,user.id,sync.base.revision)){
        report('This backup exceeds the 4 MB account limit. Your workspace is unchanged.')
        return
      }
      review(parsed)
    }catch{report('Invalid backup. Choose a KramOS JSON file up to 12 MB. Nothing changed.')}
  }
  function apply(){
    try{
      if(sync?.dirty){
        report('Finish syncing your current changes before restoring a backup.')
        return
      }
      download(backup(store()))
      restore(store(),pending)
      if(sync){
        sync.changed()
        publishRemote()
        review(null)
      }else location.reload()
    }catch{report('Restore failed. Check available browser storage and try again.')}
  }
  return <div className="backups">
    <h4>{sync?'Account data':'Browser data'}</h4>
    <p>{sync?'Restores sync to all devices.':'Your work stays in this browser.'} Backups include private journal entries in plain text. Keep the file somewhere safe.</p>
    {pending?<div>
      <p>Replace {sync?'your account’s data':'this browser’s data'} with {pending.data.tasks.length} task records, {pending.data.journals.length} journals and all other saved work from this file? Any active timer will stop.</p>
      {calendarSync.enabled&&<p role="alert">Two-way sync is on. Restoring can add or change events in Google Calendar and delete linked events for tasks missing from this backup.</p>}
      <p>Close other KramOS tabs first. A copy of your current data will download before restoring.</p>
      <div className="editor-actions"><Button onClick={()=>review(null)}>Cancel</Button>
      <Button className="danger" onClick={apply}>Replace and restore</Button></div>
    </div>:<div className="backup-actions">
      <Button onClick={()=>{try{download(backup(store()))}catch{report('Could not read workspace data.')}}}><Download/>Download backup</Button>
      <label><Upload/>Restore<input aria-label="Restore backup" type="file" accept=".json,application/json" onChange={load}/></label>
    </div>}
    {message&&<p role="alert">{message}</p>}
  </div>
}
