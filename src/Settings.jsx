import React,{useState} from 'react'
import {ArrowUpRight,Cloud,Monitor,RefreshCw} from 'lucide-react'
import {useAccount} from './accountState'
import {pages} from './Today.jsx'
import {Backups,download} from './Tools'
import {backup} from './backup.mjs'
import {call} from './Account'
import {Button,Modal} from './ui'
import './settings.css'

const key=user=>'kramos.preferences.v1.'+(user?.id||'guest')
const lengths=[15,25,45]
const views=Object.entries(pages).filter(([id])=>id!=='settings')
export function preferences(user){
  let saved
  try{saved=JSON.parse(localStorage.getItem(key(user)))}catch{}
  return {
    home:views.some(([id])=>id===saved?.home)?saved.home:'today',
    minutes:lengths.includes(saved?.minutes)?saved.minutes:25
  }
}

function Name({profile,setProfile}){
  const [draft,type]=useState(profile)
  const name=draft.trim()
  return <form className="settings-row" onSubmit={event=>{
    event.preventDefault()
    if(name&&name!==profile)setProfile(name)
  }}>
    <label htmlFor="workspace-name">Workspace name</label>
    <div className="settings-actions">
      <input id="workspace-name" maxLength={80} value={draft} onChange={e=>type(e.target.value)}/>
      <Button type="submit" className="outline" disabled={!name||name===profile}>Save</Button>
    </div>
  </form>
}

function Inbox({user}){
  const [messages,list]=useState(null)
  const [error,warn]=useState('')
  const [busy,wait]=useState(false)
  async function load(reference){
    if(reference&&!window.confirm('Close this request and permanently remove its message and reply address?'))return
    wait(true)
    warn('')
    try{
      const result=await call(reference?'close-request':'inbox',{account:user.id,reference})
      list(result.messages)
    }catch{list(null);warn('Inbox unavailable. Check your connection and sign in again.')}
    finally{wait(false)}
  }
  return <>
    <h2>Support inbox</h2>
    <div className="settings-group">
      <div className="settings-row">
        <span>{messages?messages.length?messages.length+' open · oldest first':'No open requests':'Private · only visible to support'}</span>
        <Button className="outline" disabled={busy} onClick={()=>load()}>{messages?'Refresh':'Open inbox'}</Button>
        {messages&&<Button disabled={busy} onClick={()=>list(null)}>Hide</Button>}
      </div>
      {error&&<p role="alert">{error}</p>}
      {messages?.map(item=><div key={item.reference} className="settings-row inbox-item">
        <div><strong>{item.category} · {new Date(item.created_at).toLocaleString()}</strong>
          <p>{item.message}</p><small>{item.reference}</small></div>
        {item.reply&&<a href={'mailto:'+encodeURIComponent(item.reply).replace('%40','@')+'?subject=KramOS%20'+item.reference}>Reply to {item.reply}</a>}
        <Button className="outline" disabled={busy} onClick={()=>load(item.reference)}>Close and delete</Button>
      </div>)}
    </div>
  </>
}

function RemoveAccount(){
  const {user,sync,status}=useAccount()
  const [open,show]=useState(false)
  const [revision,remember]=useState(null)
  const [busy,wait]=useState(false)
  const [error,warn]=useState('')
  const sent=revision!==null
  const blocked=sync.dirty||sync.conflict||status!=='Synced'
  function cancel(){
    if(busy)return
    show(false)
    remember(null)
    warn('')
  }
  async function sendCode(){
    if(blocked||busy)return
    wait(true)
    warn('')
    try{
      const current=sync.base.revision
      await call('delete-code',{account:user.id})
      remember(current)
    }catch(e){
      warn(({429:'Too many attempts. Wait before requesting another code.',501:'Automatic deletion isn’t configured. Contact support to request deletion.'})[e.status]||'Couldn’t send a code. Check your connection and try again.')
    }finally{wait(false)}
  }
  async function submit(e){
    e.preventDefault()
    if(blocked||busy)return
    if(!sent)return sendCode()
    const fields=new FormData(e.currentTarget)
    const otp=String(fields.get('otp')||'').replace(/[\s-]/g,'')
    const confirm=String(fields.get('confirm')||'').trim().toUpperCase()
    if(!/^\d{4,10}$/.test(otp))return warn('Enter the numeric code from the latest email.')
    if(confirm!=='DELETE')return warn('Type DELETE in the confirmation field to continue.')
    wait(true)
    warn('')
    try{
      const result=await call('delete-account',{account:user.id,revision,otp,confirm})
      if(!result.deleted)throw Error()
      sync.stop()
      try{
        localStorage.removeItem('kramos.account')
        localStorage.removeItem(key(user))
        sessionStorage.setItem('kramos.deletion',result.revokeFailed?'revoke':'deleted')
      }catch{}
      history.replaceState(null,'',location.pathname+'#welcome')
      location.reload()
    }catch(e){
      if(e.status===409)remember(null)
      warn(({400:'Invalid or expired code. Request a new code and try again.',401:'Session expired. Sign in again to continue.',409:'Your work changed. Cancel and sync before trying again.',429:'Too many attempts. Please wait before trying again.',501:'Automatic deletion isn’t configured. Contact support to request deletion.'})[e.status]||'Couldn’t confirm deletion. Check your account or contact support before retrying.')
    }finally{wait(false)}
  }
  return <div className="settings-group">
    <div className="settings-row">
      <div><strong>Delete account</strong><p>This permanently removes your cloud workspace and KramOS login.</p></div>
      {!open&&<Button className="outline erase" onClick={()=>show(true)}>Delete account</Button>}
    </div>
    {open&&<Modal close={cancel} aria-labelledby="erase-title"><form className="erase-form" noValidate onSubmit={submit}>
      <h3 id="erase-title">{sent?'Confirm permanent deletion':'Delete your KramOS account?'}</h3>
      <p><strong>{user.email}</strong></p>
      {!sent&&<>
        <p>All synced work, including journals, will be lost. Calendar will disconnect. Your Google account, events, guest data, local photos, support messages and exported files remain.</p>
        <Button type="button" className="outline" onClick={()=>download(backup(sync.store))}>Download backup first</Button>
      </>}
      {sent&&<>
        <p>Enter the latest code from your email. Your account and synced work are still active until you press Permanently delete account.</p>
        <label>Email code<input name="otp" autoFocus required inputMode="numeric" autoComplete="one-time-code"/></label>
        <Button className="outline" type="button" disabled={!!blocked||busy} onClick={e=>{e.currentTarget.form.reset();sendCode()}}>Send a new code</Button>
        <label>Type DELETE to confirm<input name="confirm" required autoComplete="off"/></label>
      </>}
      {blocked&&<p>Finish syncing before deleting your account.</p>}
      {error&&<p role="alert">{error} <a href="#contact">Contact support</a></p>}
      <div className="settings-row">
        <Button className="outline" type="button" disabled={busy} onClick={cancel}>Cancel</Button>
        <Button type="submit" className="outline erase" disabled={!!blocked||busy}>{busy?'Please wait…':sent?'Permanently delete account':'Send verification code'}</Button>
      </div>
    </form></Modal>}
  </div>
}

export default function Settings({profile,setProfile,edit,defaults,setDefaults}){
  const {user,status,sync,lastSynced}=useAccount()
  const [error,warn]=useState(false)
  function change(values){
    const next={...defaults,...values}
    try{localStorage.setItem(key(user),JSON.stringify(next));warn(false)}
    catch{warn(true);return}
    setDefaults(next)
  }
  return <div className="settings-page">
    <h2>Account</h2>
    <div className="settings-group">
      <div className="settings-row">
        <div className="settings-person">
          <span aria-hidden="true">{Array.from(profile)[0]?.toUpperCase()}</span>
          <div><strong>{profile}</strong><p>{user?.email||'Guest workspace'}</p></div>
        </div>
        <Button className="mint" onClick={()=>edit('Account')}>{user?'Manage account':'Sign in or create account'}</Button>
      </div>
      <Name key={profile} {...{profile,setProfile}}/>
      <div className="settings-row">
        <div><strong>{user?<><Cloud/>{status||'Cloud sync'}</>:<><Monitor/>Saved in this browser</>}</strong>
          <p>{user?(sync.dirty?'Wait for changes to sync before signing out.':lastSynced?'Last synced at '+new Date(lastSynced).toLocaleTimeString():'Checking for updates…'):'Sign in to sync across devices. You choose whether to import your guest data.'}</p>
        </div>
        {user&&<Button className="outline" disabled={sync.busy||!!sync.conflict} onClick={()=>sync.flush(true)}><RefreshCw/>Sync now</Button>}
      </div>
    </div>
    <h2>On this device</h2>
    <div className="settings-group">
      <label className="settings-row">Open KramOS to
        <select value={defaults.home} onChange={e=>change({home:e.target.value})}>
          {views.map(([id,[name]])=><option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="settings-row">Default focus length
        <select value={defaults.minutes} onChange={e=>change({minutes:Number(e.target.value)})}>
          {lengths.map(n=><option key={n} value={n}>{n} minutes</option>)}
        </select>
      </label>
      {error&&<p role="alert">Couldn’t save preferences. Check your browser storage.</p>}
    </div>
    <h2>Data and privacy</h2>
    <div className="settings-group"><Backups/>
      <div className="settings-row"><a href="#privacy">Privacy policy</a><a href="#terms">Terms of use</a><a href="#contact">Contact and feedback</a><a href="#welcome">Welcome and help <ArrowUpRight/></a></div>
    </div>
    {user?.canSupport&&<Inbox user={user}/>}
    {user&&<RemoveAccount/>}
  </div>
}
