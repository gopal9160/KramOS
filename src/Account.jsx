import React,{useEffect,useRef,useState} from 'react'
import {Account,useAccount} from './accountState'
import {Cloud,CloudOff,LogIn,LogOut,Mail,RefreshCw} from 'lucide-react'
import {Button} from './ui'
import {bindWorkspace,publishRemote} from './data'
import {WorkspaceSync} from './sync.mjs'
import {equal,fitsSync,hasWork,mergeWork,MemoryStore,snapshot,validateWorkspace} from './cloudData.mjs'
import {backup} from './backup.mjs'
import {download} from './Tools'
import {useCalendarSync} from './useCalendarSync'
import './account.css'

const sessionHint='kramos.account'
const returnPage='kramos.signin.page'
const loginMessages={
  cancelled:'Google sign-in was cancelled. You can try again or use an email code.',
  expired:'This sign-in request expired. Start again and finish in the same tab.',
  identity:'Google could not verify this address. Use a Gmail or Google Workspace account, or sign in by email.',
  conflict:'Use the Google account linked to this workspace or sign in by email.',
  failed:'Google sign-in didn’t finish. Try again or use an email code.',
  unavailable:'Google sign-in is unavailable right now. Try again or use an email code.'
}

function readLoginReturn(){
  const url=new URL(location.href)
  const result=url.searchParams.get('login')
  if(!result)return ''
  const page=sessionStorage.getItem(returnPage)
  sessionStorage.removeItem(returnPage)
  url.searchParams.delete('login')
  if(page&&/^#[a-z]+$/.test(page))url.hash=['#welcome','#privacy'].includes(page)?'#today':page
  history.replaceState(history.state,'',url)
  return result
}

function browserData(){
  try{return validateWorkspace(snapshot(localStorage))}
  catch{return null}
}

export async function call(action,values={}){
  const response=await fetch('/api/cloud',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:action==='calendar-sync',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values}),signal:AbortSignal.timeout(25000)})
  if(!response.ok)throw Object.assign(Error('Cloud unavailable'),{status:response.status})
  return response.json()
}

const returned=readLoginReturn()

export function AccountProvider({children}){
  const [loading,load]=useState(()=>returned==='success'||!!localStorage.getItem(sessionHint))
  const [account,set]=useState(()=>Object.hasOwn(loginMessages,returned)?{prompt:true,loginError:loginMessages[returned]}:null)
  const [status,update]=useState('')
  const [lastSynced,stamp]=useState(null)
  const calendarSync=useCalendarSync(account,call)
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
      if(!localStorage.getItem(sessionHint)&&returned!=='success')return
      try{
        const {user,twoWay,...initial}=await call('open')
        if(stopped)return
        if(returned==='success')localStorage.setItem(sessionHint,crypto.randomUUID())
        calendarSync.enable(!!twoWay)
        sync=new WorkspaceSync({initial,
          editing:()=>!!document.querySelector('dialog[open]:not([inert]),.notebook:not([inert])'),
          request:async(revision,data)=>{
            const tasksChanged=data&&!equal(sync.base.data.tasks,data.tasks)
            const response=await call('sync',{account:user.id,revision,data})
            if(response.saved&&tasksChanged)setTimeout(()=>calendarSync.refresh(),0)
            return response
          },
          notify:(value,remote)=>{
            if(value==='Synced')stamp(Date.now())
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
        stamp(Date.now())
        update(sync.status)
        set({user,sync,prompt:!initial.revision&&hasWork(browserData()??{})})
        load(false)
      }catch(error){
        if(stopped)return
        if(error.status===401){
          localStorage.removeItem(sessionHint)
          if(returned==='success')set({prompt:true,loginError:'Your browser didn’t keep the sign-in cookie. Allow cookies for KramOS and try again.'})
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
      <Button className="mint" onClick={()=>{
        if(returned==='success')localStorage.setItem(sessionHint,crypto.randomUUID())
        location.reload()
      }}>Retry</Button></>}
  </div>
  return <Account.Provider value={{...account,status,calendarSync,lastSynced}}>{children}</Account.Provider>
}

export function AccountButton({open}){
  const {user,status}=useAccount()
  const Icon=!user?LogIn:status==='Synced'||status==='Saving…'?Cloud:CloudOff
  return <Button className="account-button" aria-label={user?'Account · '+status:'Sign in'} title={user?status:'Sign in'} onClick={open}>
    <Icon/><span>{user?status:'Sign in'}</span>
  </Button>
}

let googleScript
function loadGoogle(){
  if(window.google?.accounts?.id)return Promise.resolve(window.google.accounts.id)
  if(!googleScript)googleScript=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://accounts.google.com/gsi/client'
    script.async=true
    const fail=()=>{clearTimeout(timer);googleScript=null;script.remove();reject(Error('Google unavailable'))}
    const timer=setTimeout(fail,10000)
    script.onload=()=>{
      if(!window.google?.accounts?.id)return fail()
      clearTimeout(timer)
      resolve(window.google.accounts.id)
    }
    script.onerror=fail
    document.head.append(script)
  })
  return googleScript
}

function GoogleButton({login,reauth}){
  const element=useRef(null)
  const latest=useRef(login)
  latest.current=login
  const [mode,show]=useState('loading')
  const [retry,attempt]=useState(0)
  useEffect(()=>{
    let active=true
    show('loading')
    async function setup(){
      // Reauthentication must keep unsaved work in memory, so it stays inline.
      const config=await call('google-options',{preferRedirect:!reauth})
      if(!active)return
      if(!config.enabled)return show('disabled')
      if(config.redirect)return show('redirect')
      const id=await loadGoogle()
      if(!active)return
      id.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,
        callback:result=>{if(active)latest.current(result.credential)}})
      const target=element.current
      id.renderButton(target,{theme:'outline',type:'standard',size:'large',text:'signin_with',
        shape:'rectangular',width:Math.min(400,Math.floor(target.clientWidth))})
      show('inline')
    }
    setup().catch(()=>{if(active)show('error')})
    return ()=>{active=false}
  },[retry,reauth])
  if(mode==='disabled')return null
  return <div className="google-login">
    <div className={mode==='inline'?'':'google-placeholder'} ref={element}/>
    {mode==='loading'&&<div role="status">Loading Google sign-in…</div>}
    {mode==='error'&&<div role="alert">Google sign-in couldn’t load. <Button type="button" onClick={()=>attempt(n=>n+1)}>Retry Google</Button></div>}
    {mode==='redirect'&&<Button type="button" className="google-direct" onClick={()=>login()}>
      <img src="/google-g.png" width="20" height="20" alt=""/>Sign in with Google
    </Button>}
    {(mode==='inline'||mode==='redirect')&&<span>or use email</span>}
  </div>
}

function SignIn({user,sync,loginError}){
  const [address,set]=useState(user?.email||'')
  const [sent,send]=useState(false)
  const [busy,wait]=useState(false)
  const [message,report]=useState(loginError||'')
  useEffect(()=>{
    const restore=e=>{if(e.persisted)wait(false)}
    window.addEventListener('pageshow',restore)
    return ()=>window.removeEventListener('pageshow',restore)
  },[])
  function finish(){
    localStorage.setItem(sessionHint,crypto.randomUUID())
    if(user)return sync.flush(true)
    if(['#welcome','#privacy'].includes(location.hash))history.replaceState(null,'','#today')
    location.reload()
  }
  async function login(credential){
    if(busy)return
    wait(true)
    report('')
    let leaving=false
    try{
      if(!credential&&!user){
        const {url}=await call('google-start')
        if(!url||new URL(url).origin!=='https://accounts.google.com')throw Error()
        sessionStorage.setItem(returnPage,location.hash)
        location.assign(url)
        leaving=true
        return
      }
      if(!credential)throw Error()
      await call('google',{credential,account:user?.id})
      await finish()
    }catch(error){
      report(error.status===409?loginMessages.conflict:loginMessages.failed)
    }finally{if(!leaving)wait(false)}
  }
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
        await finish()
      }
    }catch(error){
      report(error.status===429?'Too many attempts. Wait a few minutes and retry.':
        sent&&error.status===400?'Invalid or expired code. Check the code or request a new one.':
        'Couldn’t connect to sign-in. Check your connection and try again.')
    }finally{wait(false)}
  }
  return <form className="cloud-form" onSubmit={submit}>
    <small>By continuing you agree to the <a href="#terms" target="_blank" rel="noreferrer">terms</a>. See our <a href="#privacy" target="_blank" rel="noreferrer">privacy policy</a>.</small>
    <p>{sent?'Enter the one-time code sent to '+address+'.':'Use Google or a code sent to your email. Your first sign-in creates an account. You choose whether to import work from this browser.'}</p>
    {!sent&&!busy&&<GoogleButton login={login} reauth={!!user}/>}
    {sent?<label>Verification code<input key="otp" autoFocus name="otp" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10}/></label>:
      <label>Email<input key="email" type="email" autoFocus required autoComplete="email" maxLength={254} readOnly={!!user} value={address} onChange={e=>set(e.target.value)}/></label>}
    {message&&<p role="alert">{message}</p>}
    <Button className="mint" disabled={busy}><Mail/>{busy?'Please wait…':sent?'Verify and sign in':'Email me a code'}</Button>
    {sent&&<Button type="button" disabled={busy} onClick={()=>{send(false);report('')}}>Request another code</Button>}
  </form>
}

export function AccountPanel({close}){
  const {sync,user,status,loginError,calendarSync}=useAccount()
  const [error,report]=useState('')
  const [busy,wait]=useState(false)
  if(!user)return <SignIn loginError={loginError}/>
  const guest=browserData()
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
      if(equal(current,data)){report('All browser records are already in this account.');return}
      if(!fitsSync(data,user.id,sync.base.revision)){report('The merged data exceeds the 4 MB account limit. Nothing was imported.');return}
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
      {!guest&&<p role="alert">Browser data could not be read. Your account is separate and can still sync.</p>}
      {guest&&hasWork(guest)&&<div className="guest-import">
        <h4>Work on this device</h4>
        <p>{guest.tasks.length} tasks, {guest.projects.length} projects, {guest.journals.length} journals and {guest.journalDrafts.length} drafts. Import all browser data, including private notes and drafts, into this account only if it belongs to you. A separate copy stays visible in browser mode after sign-out.</p>
        {calendarSync.enabled&&guest.tasks.some(t=>t.date)&&<p>Imported dated tasks will also sync to your primary Google Calendar.</p>}
        <Button className="mint" disabled={busy||sync.dirty} onClick={importGuest}>Import browser data</Button>
      </div>}
    </>}
    {error&&<p role="alert">{error}</p>}
    <Button onClick={logout} disabled={busy||sync.dirty}><LogOut/>Sign out</Button>
    <a href="#contact" onClick={close}>Contact and feedback</a>
  </div>
}
