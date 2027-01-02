import React,{useEffect,useState} from 'react'
import {ArrowRight,ArrowUpRight,Check,ChevronDown,RotateCcw,X,Zap} from 'lucide-react'
import {AccountPanel,call} from './Account'
import {useAccount} from './accountState'
import {Button,Modal} from './ui'
import './welcome.css'

function Example(){
  const [rescued,change]=useState(false)
  const plan=[
    ['Review the proposal','1:00 PM','3:15 PM'],
    ['Send revisions','2:15 PM','4:30 PM'],
    ['Sort project notes','3:00 PM','Tomorrow'],
    ['Team call','4:00 PM','4:00 PM']
  ]
  return <div className="sample-plan">
    <div className="sample-time"><span>Example day</span><span>3:10 PM</span></div>
    <h2 aria-live="polite">{rescued?'Your call stays at four.':'Three tasks slipped.'}</h2>
    <p>{rescued?'Two tasks fit today. Notes can wait until tomorrow.':'You have until five, with a team call in between.'}</p>
    <ul>{(rescued?[plan[0],plan[3],plan[1],plan[2]]:plan).map(([name,before,after])=><li key={name} className={before===after?'fixed':rescued?'moved':'late'}>
      <span>{name}</span><b>{rescued?after:before}</b>
    </li>)}</ul>
    <Button onClick={()=>change(!rescued)}>{rescued?<><RotateCcw/>Reset example</>:<><Zap/>Try Rescue My Day</>}</Button>
  </div>
}

const facts=[
  ['Can I use KramOS without an account?','Yes. Start with Today and type your first task. Tasks, the calendar, focus sessions, challenges, journals and reports work in guest mode. Sign in if you want to sync across devices. Google Calendar needs a separate connection.'],
  ['How do I keep my work?','Open Profile and backups to download a copy. Guest work stays in this browser profile. Clearing site data, switching profiles or closing a private window can make it unavailable.'],
  ['What happens when I sign up later?','Sign in on the device where you started, then choose Import browser data in Account and sync. Review the account email first. Import copies your guest work, including notes and journal drafts. The guest copy stays on this device after sign-out.'],
  ['Can I share a challenge without sharing my tasks?','Yes. Open Challenges, pick a challenge and choose Daily report. Select the targets you want to show. Review the picture and caption before sharing. KramOS never posts automatically.']
]
function DataGuide(){
  return <section className="welcome-data">
    <a href="#welcome">← Back to KramOS</a>
    <h1>Privacy policy</h1>
    <p>Updated January 2, 2027. Dexterr operates KramOS from India. You can plan your day as a guest, sign in for cloud sync or connect Google Calendar separately.</p>
    <h2>Using this browser</h2>
    <p>Guest work is stored in this browser profile. Anyone using the same profile can see it. Clearing site data can erase it. Background photos and report styles stay on this browser, even when you use an account.</p>
    <h2>Signing in and importing</h2>
    <p>We use your verified email and account ID to sign you in and keep your workspace separate. Your workspace name, tasks, schedules, notes, goals, projects, habits, challenges, focus history, journals and drafts sync across devices. Wait for “Synced” before leaving. Importing guest work is optional and leaves the original copy in this browser.</p>
    <h2>Connecting Google Calendar</h2>
    <p>Google sign-in provides your email and an account identifier. If you connect Calendar, KramOS reads your calendar list and event details to display your schedule and match linked tasks. The server stores encrypted connection credentials and sync records. Google data is used only to provide these features. We do not sell it, use it for ads or train AI models on it.</p>
    <p>Calendar access is separate from sign-in. With two-way sync, changes to linked tasks can create, update or delete events on your primary calendar. Imported dated tasks can also be sent to Google. You can disconnect in Calendar.</p>
    <p>Two-way permission covers events on calendars you own. KramOS limits writes to your primary calendar. Disconnecting stops future sync. You can also <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">revoke Google access</a>. KramOS uses and transfers Google API data under the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
    <h2>Exporting and sharing</h2>
    <p>Profile and backups exports a plain-text file including private entries. Keep it somewhere safe. Uploaded photos and running timers are excluded. Draft on X sends the caption to X when you click it. You attach the image and decide when to post.</p>
    <h2>Providers and retention</h2>
    <p>Vercel hosts KramOS and processes network requests. Neon provides account verification and database storage. Session cookies keep you signed in. Google handles optional Google services. Processing can take place outside India, including in Singapore. Providers may retain operational logs and backup copies under their own retention schedules.</p>
    <p>Cloud records stay until you remove them or delete your account. Successful account deletion removes the active workspace, login and Calendar connection. If cleanup fails, we may keep account identifiers to finish the request. Google events, guest work, local photos and downloaded files remain. Clear site data and delete downloads separately to erase those copies.</p>
    <p>Support messages, optional reply addresses and a time-based hash of your network address are stored separately for support and abuse prevention. We keep requests until reviewed and closed. Include your reference when asking us to remove a request.</p>
    <h2>Your choices and complaints</h2>
    <p>Use Settings to download a backup, update your workspace name or request deletion. If deletion is unavailable, or to request access, correction, erasure, withdrawal of consent or a grievance review, <a href="#contact">contact Dexterr</a> and select Privacy. Include a reply email if you want a response. We may need to verify your identity. Never send passwords, login codes or journal contents.</p>
    <a className="mint" href="#settings">Open Settings <ArrowRight/></a>
  </section>
}

function Terms(){
  return <section className="welcome-data">
    <a href="#welcome">← Back to KramOS</a>
    <h1>Terms of use</h1>
    <p>Updated January 2, 2027. Dexterr provides KramOS from India. These terms cover guest use, accounts and optional connected services. By using KramOS you agree to these terms.</p>
    <h2>Your workspace</h2>
    <p>You keep ownership of your content. You give us permission to store, process and display it to provide the features you choose. Only upload or share material you have permission to use.</p>
    <h2>Responsible use</h2>
    <p>Keep your device and sign-in codes private. Do not access anyone else’s workspace, send spam, disrupt the service or use it unlawfully. We may restrict access to prevent abuse.</p>
    <h2>Backups and connected services</h2>
    <p>Features may change and outages or sync errors can occur. Keep backups and verify important deadlines. Check linked Calendar changes and shared reports carefully. Other providers’ terms apply when you use their services.</p>
    <h2>Leaving KramOS</h2>
    <p>You can stop using the planner at any time. Export your work before deleting your account. See our <a href="#privacy">privacy policy</a> for storage details. These terms do not limit rights you have under applicable law.</p>
    <p>We’ll publish updated terms here with a new effective date. <a href="#contact">Contact us</a> with questions.</p>
  </section>
}

function Contact(){
  const [busy,wait]=useState(false)
  const [error,warn]=useState('')
  const [receipt,save]=useState('')
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const values=Object.fromEntries(new FormData(event.currentTarget))
    if(!values.message.trim())return warn('Please write a message.')
    wait(true)
    warn('')
    try{
      const result=await call('support',values)
      if(!result.reference)throw Error()
      save(result.reference)
    }catch(e){warn(e.status===429?'Too many requests. Try again in an hour.':'Your message hasn’t been confirmed. Keep a copy and try again later.')}
    finally{wait(false)}
  }
  return <section className="welcome-data">
    <a href="#welcome">← Back to KramOS</a>
    <h1>Contact and feedback</h1>
    {receipt?<div role="status"><h2>Message received</h2><p>Keep this reference for follow-up.</p><code>{receipt}</code></div>:
      <form className="contact-form" onSubmit={submit}>
        <label>Topic<select name="category"><option value="Bug">Report a bug</option><option value="Idea">Suggest a feature</option><option>Account</option><option>Privacy</option></select></label>
        <label>Message<textarea name="message" required maxLength={2000} rows={6} placeholder="What happened, or what would you like to improve?"/></label>
        <label>Reply email (optional)<input name="reply" type="email" autoComplete="email" maxLength={254}/></label>
        <p>Dexterr receives your message privately. Add a reply address if you want a response. Leave out passwords, codes, backups and private entries. See our <a href="#privacy" target="_blank" rel="noreferrer">privacy policy</a>.</p>
        {error&&<p role="alert">{error}</p>}
        <Button className="mint" disabled={busy}>{busy?'Sending…':'Send message'}</Button>
      </form>}
  </section>
}

export default function Welcome({screen}){
  const {user}=useAccount()
  const [receipt]=useState(()=>{try{return sessionStorage.getItem('kramos.deletion')}catch{return null}})
  useEffect(()=>{try{sessionStorage.removeItem('kramos.deletion')}catch{}},[])
  const [auth,show]=useState('')
  const close=()=>show('')
  useEffect(()=>{
    document.title=({'#privacy':'Privacy policy','#terms':'Terms of use','#contact':'Contact'}[screen]||'Plan your day')+' · KramOS'
    close()
  },[screen])
  return <main className="welcome">
    <header>
      <a href="#welcome" className="welcome-brand"><Zap/>KramOS</a>
      {user?<a href="#today">Open workspace <ArrowUpRight/></a>:<>
        <button onClick={()=>show('Sign in')}>Sign in</button>
        <button className="outline" onClick={()=>show('Sign up')}>Sign up</button>
      </>}
    </header>
    {receipt&&!user&&screen==='#welcome'&&<div className="welcome-data" role="status">
      <h2>Your KramOS account was deleted.</h2>
      <p>Your cloud workspace was removed. Guest data and downloads remain on this device.</p>
      {receipt==='revoke'&&<a href="https://myaccount.google.com/connections">Remove remaining Google access</a>}
    </div>}
    {screen==='#privacy'?<DataGuide/>:screen==='#terms'?<Terms/>:screen==='#contact'?<Contact/>:<>
      <section className="welcome-intro">
        <div className="welcome-copy">
          <h1>Plans changed?<br/><em>Rescue your day.</em></h1>
          <p>KramOS finds room for unfinished tasks around fixed meetings. Pick what to do next, start a focus timer and see your goals move forward.</p>
          <a href="#today" className="mint">{user?'Open my workspace':'Start without an account'} <ArrowRight/></a>
          {!user&&<small><Check/>Saved in this browser. Sign up anytime to sync.</small>}
        </div>
        <Example/>
      </section>
      <section className="welcome-faq">
        <h2>Before you start</h2>
        <div>{facts.map(([q,a])=><details key={q}><summary>{q}<ChevronDown/></summary><p>{a}</p></details>)}</div>
      </section>
    </>}
    <footer><span>KramOS</span><a href="#privacy">Privacy</a><a href="#terms">Terms</a><a href="#contact">Contact</a><a href="#today">Open Today <ArrowRight/></a></footer>
    {auth&&<Modal aria-labelledby="welcome-login" close={close}>
      <Button className="close" aria-label="Close" onClick={close}><X/></Button>
      <h3 id="welcome-login">{auth}</h3>
      <AccountPanel close={close}/>
      <a className="guest-route" href="#today">Continue without an account <ArrowRight/></a>
    </Modal>}
  </main>
}
