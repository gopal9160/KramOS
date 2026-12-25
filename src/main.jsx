import '@fontsource-variable/inter/index.css'
import {migrate} from './data'

function recover(){
  const root=document.getElementById('root')
  const heading=document.createElement('h1')
  heading.textContent='KramOS couldn’t open this workspace'
  const detail=document.createElement('p')
  detail.textContent='Check your connection and browser storage. Download a recovery copy before changing site data. It may contain private notes and journal entries.'
  const reload=document.createElement('button')
  reload.textContent='Try again'
  reload.onclick=()=>location.reload()
  root.replaceChildren(heading,detail,reload)
  try{
    const raw=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('kram.')).map(k=>[k,localStorage.getItem(k)]))
    if(!Object.keys(raw).length)return
    const copy=document.createElement('a')
    copy.href=URL.createObjectURL(new Blob([JSON.stringify(raw)],{type:'application/json'}))
    copy.download='KramOS-raw-recovery.json'
    copy.textContent='Download raw data for recovery'
    root.append(copy)
  }catch{detail.textContent='Browser storage is unavailable. Enable site storage and try again.'}
}

async function boot(){
  try{
    migrate()
    const {mount}=await import('./Workspace')
    mount(recover)
  }catch{recover()}
}
boot()
