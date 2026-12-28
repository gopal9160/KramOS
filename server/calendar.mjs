import {createHash,randomBytes} from 'node:crypto'
import {CompactEncrypt,compactDecrypt} from 'jose'

const api='https://www.googleapis.com/calendar/v3'
const oauth='https://oauth2.googleapis.com'
const scopes=['calendar.events.readonly','calendar.calendarlist.readonly'].map(s=>'https://www.googleapis.com/auth/'+s)
const opaque=value=>createHash('sha256').update(value).digest('base64url')
const random=()=>randomBytes(32).toString('base64url')
const problem=status=>Object.assign(Error('Calendar unavailable'),{calendarStatus:status})

async function request(fetcher,url,init={}){
  const response=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)})
  const result=await response.json().catch(()=>null)
  if(!response.ok){
    if(result?.error==='invalid_grant')throw problem('reconnect')
    if(response.status===401)throw problem('expired')
    const reasons=result?.error?.errors?.map(x=>x.reason)||[]
    if(reasons.includes('accessNotConfigured'))throw problem('disabled')
    if(reasons.includes('insufficientPermissions'))throw problem('reconnect')
    throw problem('unavailable')
  }
  if(!result)throw problem('unavailable')
  return result
}

// Query only the displayed range. Replacing its contents reflects edits,
// cancellations and exceptions to recurring events without storing copies.
export async function readEvents(fetcher,access,from,to){
  const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&
    Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
  const day=86400000
  if(!date(from)||!date(to)||from>to||Date.parse(to)-Date.parse(from)>41*day)throw problem('range')
  // Include adjacent days for users on opposite sides of UTC and floating all-day dates.
  const timeMin=new Date(Date.parse(from)-day).toISOString()
  const timeMax=new Date(Date.parse(to)+2*day).toISOString()
  async function list(path,params){
    const items=[]
    let pageToken
    do{
      const query=new URLSearchParams(params)
      if(pageToken)query.set('pageToken',pageToken)
      const page=await request(fetcher,api+path+'?'+query,{headers:{Authorization:'Bearer '+access}})
      items.push(...(page.items||[]))
      pageToken=page.nextPageToken
    }while(pageToken)
    return items
  }
  const calendars=await list('/users/me/calendarList',{maxResults:250,minAccessRole:'reader',
    fields:'nextPageToken,items(id,summary,summaryOverride,primary,selected,backgroundColor)'})
  const visible=calendars.filter(c=>c.selected===true||(c.primary&&c.selected!==false))
  const events=new Map()
  for(let i=0;i<visible.length;i+=4){
    const batch=await Promise.all(visible.slice(i,i+4).map(c=>list('/calendars/'+encodeURIComponent(c.id)+'/events',{
      timeMin,timeMax,singleEvents:true,showDeleted:false,maxResults:2500,timeZone:'UTC',
      fields:'nextPageToken,items(id,iCalUID,summary,start,end,htmlLink,status,transparency,colorId,recurringEventId)'
    })))
    batch.forEach((rows,j)=>{
      const calendar=visible[i+j]
      for(const e of rows){
        if(e.status==='cancelled'||!e.id||!e.start||!e.end)continue
        const start=e.start.dateTime||e.start.date,end=e.end.dateTime||e.end.date
        if(!start||!end)continue
        const id=opaque(JSON.stringify([e.iCalUID||[calendar.id,e.id],start,end]))
        if(events.has(id)&&!calendar.primary)continue
        const link=/^https:\/\/(?:calendar\.google\.com\/|www\.google\.com\/calendar\/)/.test(e.htmlLink)?e.htmlLink:null
        events.set(id,{id,start,end,allDay:!!e.start.date,busy:e.transparency!=='transparent',
          title:e.summary||'Busy',calendar:calendar.summaryOverride||calendar.summary||'Google Calendar',
          colorId:e.colorId,background:calendar.backgroundColor,recurring:!!e.recurringEventId,link})
      }
    })
  }
  return {status:'connected',calendars:visible.length,events:[...events.values()]}
}

export function googleCalendar({query,clientId,secret,key,origin,fetcher=fetch}){
  const bytes=Buffer.from(key||'','base64')
  if(!query||!clientId||!secret||bytes.length!==32)return null
  const redirect=origin+'/api/cloud'
  let ready
  async function setup(){
    await query('CREATE SCHEMA IF NOT EXISTS kramos')
    await query('CREATE TABLE IF NOT EXISTS kramos.calendar_links(owner_id text PRIMARY KEY, sealed text NOT NULL)')
    await query('ALTER TABLE kramos.calendar_links ENABLE ROW LEVEL SECURITY')
  }
  async function db(sql,args){
    ready??=setup().catch(e=>{ready=null;throw e})
    await ready
    return query(sql,args)
  }
  async function seal(owner,kind,value){
    return new CompactEncrypt(Buffer.from(JSON.stringify({owner,kind,value})))
      .setProtectedHeader({alg:'dir',enc:'A256GCM'}).encrypt(bytes)
  }
  async function unseal(owner,kind,encrypted){
    const {plaintext}=await compactDecrypt(encrypted,bytes,{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
    const saved=JSON.parse(Buffer.from(plaintext).toString())
    if(saved.owner!==owner||saved.kind!==kind)throw problem('invalid')
    return saved.value
  }
  async function exchange(values){
    const body=new URLSearchParams({client_id:clientId,client_secret:secret,...values})
    const tokens=await request(fetcher,oauth+'/token',{method:'POST',body})
    if(!tokens.access_token||!Number.isFinite(tokens.expires_in))throw problem('unavailable')
    return {access:tokens.access_token,refresh:tokens.refresh_token||values.refresh_token,
      expires:Date.now()+tokens.expires_in*1000,scope:tokens.scope}
  }
  return {
    async start(user){
      const state=random(),verifier=random()
      const params=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',
        scope:['openid','email',...scopes].join(' '),prompt:'consent',access_type:'offline',
        state,code_challenge:opaque(verifier),code_challenge_method:'S256'})
      return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+params,
        cookie:await seal(user.id,'challenge',{state,verifier,until:Date.now()+600000})}
    },
    async finish(user,cookie,params){
      if(!cookie)return 'invalid'
      const challenge=await unseal(user.id,'challenge',cookie)
      if(challenge.until<Date.now()||challenge.state!==params.get('state'))return 'invalid'
      if(!params.get('code')||params.has('error'))return 'cancelled'
      const tokens=await exchange({code:params.get('code'),grant_type:'authorization_code',
        redirect_uri:redirect,code_verifier:challenge.verifier})
      if(!tokens.refresh||!scopes.every(s=>tokens.scope?.split(' ').includes(s)))return 'permissions'
      const identity=await request(fetcher,'https://openidconnect.googleapis.com/v1/userinfo',
        {headers:{Authorization:'Bearer '+tokens.access}})
      if(identity.email_verified!==true||!user.email||identity.email?.toLowerCase()!==user.email.toLowerCase())return 'mismatch'
      await db('INSERT INTO kramos.calendar_links(owner_id,sealed) VALUES ($1,$2) ON CONFLICT(owner_id) DO UPDATE SET sealed=excluded.sealed',
        [user.id,await seal(user.id,'tokens',tokens)])
      return 'connected'
    },
    async disconnect(user){
      const [row]=await db('DELETE FROM kramos.calendar_links WHERE owner_id=$1 RETURNING sealed',[user.id])
      if(row){
        try{
          const {refresh}=await unseal(user.id,'tokens',row.sealed)
          const res=await fetcher(oauth+'/revoke',{method:'POST',body:new URLSearchParams({token:refresh}),
            redirect:'error',signal:AbortSignal.timeout(6000)})
          if(!res.ok)return {status:'disconnected',revokeFailed:true}
        }catch{return {status:'disconnected',revokeFailed:true}}
      }
      return {status:'disconnected'}
    },
    async read(user,from,to){
      const [row]=await db('SELECT sealed FROM kramos.calendar_links WHERE owner_id=$1',[user.id])
      if(!row)return {status:'disconnected'}
      const tokens=await unseal(user.id,'tokens',row.sealed)
      try{
        if(tokens.expires>Date.now()+60000){
          try{return await readEvents(fetcher,tokens.access,from,to)}
          catch(error){if(error.calendarStatus!=='expired')throw error}
        }
        const next=await exchange({grant_type:'refresh_token',refresh_token:tokens.refresh})
        // A refresh racing a disconnect must never recreate the connection.
        const updated=await db('UPDATE kramos.calendar_links SET sealed=$2 WHERE owner_id=$1 AND sealed=$3 RETURNING owner_id',
          [user.id,await seal(user.id,'tokens',next),row.sealed])
        if(!updated.length){
          const [current]=await db('SELECT sealed FROM kramos.calendar_links WHERE owner_id=$1',[user.id])
          if(!current)return {status:'disconnected'}
          return await readEvents(fetcher,(await unseal(user.id,'tokens',current.sealed)).access,from,to)
        }
        return await readEvents(fetcher,next.access,from,to)
      }catch(e){
        return {status:e.calendarStatus==='expired'?'reconnect':e.calendarStatus||'unavailable'}
      }
    }
  }
}
