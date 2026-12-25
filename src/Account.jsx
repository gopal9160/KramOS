import React,{useEffect,useState} from 'react'
import {Account,useAccount} from './accountState'
import {Cloud,CloudOff,LogIn,LogOut,Mail,RefreshCw} from 'lucide-react'
import {Button} from './ui'
import {bindWorkspace,publishRemote} from './data'
import {WorkspaceSync} from './sync.mjs'
import {hasWork,mergeWork,MemoryStore,snapshot,validateWorkspace} from './cloudData.mjs'
import {backup} from './backup.mjs'
import {download} from './Tools'
import './account.css'

const sessionHint='kramos.account'

async function call(action,values={}){
  const response=await fetch('/api/cloud',{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values}),signal:AbortSignal.timeout(25000)})
  if(!response.ok)throw Object.assign(Error('Cloud unavailable'),{status:response.status})
  return response.json()
}

export function AccountProvider({children}){
  const [loading,load]=useState(()=>!!localStorage.getItem(sessionHint))
  const [account,set]=useState(null)
  const [status,update]=useState('')
  const [failed,fail]=useState(false)
  useEffect(()=>{
    let stopped=false,sync,idle=Date.now()
    const active=()=>{idle=Date.now()}
    const refresh=()=>{active();sync?.flush()}
    const protect=e=>{if(sync?.dirty){e.preventDefault();e.returnValue=true}}
    const switchTab=e=>{
      if(e.key!==sessionHint)return
      if(sync?.dirty){update('Sign in again');return}
      location.reload()
    }
    async function open(){
      if(!localStorage.getItem(sessionHint))return
      try{
        const {user,...initial}=await call('open')
        if(stopped)return
        sync=new WorkspaceSync({initial,
          editing:()=>!!document.querySelector('dialog[open],.notebook'),
          request:(revision,data)=>call('sync',{account:user.id,revision,data}),
          notify:(value,remote)=>{
            update(value)
            if(remote)publishRemote()
            if(value==='Sign in again'&&!sync.dirty){
              sync.stop()
              localStorage.removeItem(sessionHint)
              location.reload()
            }
          }
        })
        bindWorkspace(sync)
        update(sync.status)
        set({user,sync,prompt:!initial.revision&&hasWork(snapshot(localStorage))})
        load(false)
      }catch(error){
        if(stopped)return
        if(error.status===401){
          localStorage.removeItem(sessionHint)
          load(false)
        }else fail(true)
      }
    }
    open()
    const timer=setInterval(()=>{
      if(sync&&(sync.dirty||(!document.hidden&&Date.now()-idle<180000)))sync.flush()
    },20000)
    const visibility=()=>{if(!document.hidden||sync?.dirty)refresh()}
    const listeners={focus:refresh,online:refresh,storage:switchTab,beforeunload:protect,pointerdown:active,keydown:active}
    for(const [type,listener] of Object.entries(listeners))window.addEventListener(type,listener)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      stopped=true
      sync?.stop()
      clearInterval(timer)
      for(const [type,listener] of Object.entries(listeners))window.removeEventListener(type,listener)
      document.removeEventListener('visibilitychange',visibility)
    }
  },[])
  if(loading)return <div className="opening" role="status">
    <Cloud/><h2>{failed?'Couldn’t open your account':'Opening your workspace…'}</h2>
    {failed&&<><p>Check your connection. Your cloud workspace hasn’t been replaced.</p>
      <Button className="mint" onClick={()=>location.reload()}>Retry</Button></>}
  </div>
  return <Account.Provider value={{...account,status}}>{children}</Account.Provider>
}

export function AccountButton({open}){
  const {user,status}=useAccount()
  const Icon=!user?LogIn:status==='Synced'||status==='Saving…'?Cloud:CloudOff
  return <Button className="account-button" aria-label={user?'Account · '+status:'Sign in'} title={user?status:'Sign in'} onClick={open}>
    <Icon/><span>{user?status:'Sign in'}</span>
  </Button>
}

function SignIn({user,sync}){
  const [address,set]=useState(user?.email||'')
  const [sent,send]=useState(false)
  const [busy,wait]=useState(false)
  const [message,report]=useState('')
  async function submit(e){
    e.preventDefault()
    const email=address.trim().toLowerCase()
    const otp=new FormData(e.currentTarget).get('otp')
    wait(true)
    report('')
    try{
      if(!sent){
        await call('send',{email})
        send(true)
      }else{
        await call('verify',{email,otp})
        localStorage.setItem(sessionHint,crypto.randomUUID())
        if(user)await sync.flush()
        else location.reload()
      }
    }catch(error){
      report(error.status===429?'Too many attempts. Wait a few minutes and retry.':
        sent&&error.status===400?'Invalid or expired code. Check the code or request a new one.':
        'Couldn’t connect to sign-in. Check your connection and try again.')
    }finally{wait(false)}
  }
  return <form className="cloud-form" onSubmit={submit}>
    <p>{sent?'Enter the one-time code sent to '+address+'.':'Use your email to sign in or create a KramOS account. You choose whether to import work from this browser.'}</p>
    {sent?<label>Verification code<input key="otp" autoFocus name="otp" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10}/></label>:
      <label>Email<input key="email" type="email" autoFocus required autoComplete="email" maxLength={254} readOnly={!!user} value={address} onChange={e=>set(e.target.value)}/></label>}
    {message&&<p role="alert">{message}</p>}
    <Button className="mint" disabled={busy}><Mail/>{busy?'Please wait…':sent?'Verify and sign in':'Email me a code'}</Button>
    {sent&&<Button type="button" disabled={busy} onClick={()=>{send(false);report('')}}>Request another code</Button>}
  </form>
}

export function AccountPanel({close}){
  const {sync,user,status}=useAccount()
  const [error,report]=useState('')
  const [busy,wait]=useState(false)
  if(!user)return <SignIn/>
  const guest=snapshot(localStorage)
  async function logout(){
    wait(true)
    try{
      await call('logout')
      sync.stop()
      localStorage.removeItem(sessionHint)
      location.reload()
    }catch{report('Couldn’t sign out. Reconnect and try again.');wait(false)}
  }
  function importGuest(){
    try{
      const current=snapshot(sync.store)
      const {data,conflicts}=mergeWork(snapshot(new MemoryStore()),current,guest)
      if(conflicts.length){report('Some items differ between this browser and your account. Download both backups before resolving those differences. Nothing was imported.');return}
      sync.store.replace(validateWorkspace(data))
      sync.changed()
      publishRemote()
      close()
    }catch{report('Import failed. Your browser data is still available.')}
  }
  return <div className="cloud-form">
    <strong>{user.email}</strong>
    <p role="status">{status}</p>
    {status==='Sign in again'?<SignIn {...{user,sync}}/>:sync.conflict?<>
      <p>Two devices changed the same records. Download this tab’s backup before choosing which edits to keep. Other records will merge.</p>
      <Button onClick={()=>download(backup(sync.store))}>Download this tab</Button>
      <Button onClick={()=>sync.resolve('local')}>Keep my edits</Button>
      <Button onClick={()=>sync.resolve('remote')}>Use cloud edits</Button>
    </>:<>
      {sync.dirty&&<p>Keep this tab open until your changes sync.</p>}
      <Button onClick={()=>sync.flush(true)}><RefreshCw/>Sync now</Button>
      {hasWork(guest)&&<div className="guest-import">
        <h4>Work on this device</h4>
        <p>{guest.tasks.length} tasks and {guest.journals.length} journals. Import all browser data, including private notes and drafts, into this account only if it belongs to you. A separate copy stays visible in browser mode after sign-out.</p>
        <Button className="mint" disabled={busy||sync.dirty} onClick={importGuest}>Import browser data</Button>
      </div>}
    </>}
    {error&&<p role="alert">{error}</p>}
    <Button onClick={logout} disabled={busy||sync.dirty}><LogOut/>Sign out</Button>
  </div>
}
