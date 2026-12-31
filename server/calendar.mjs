import {createHash,randomBytes} from 'node:crypto'
import {CompactEncrypt,compactDecrypt} from 'jose'

import {canEdit,initialMirror,reconcile} from './calendarSync.mjs'

const api='https://www.googleapis.com/calendar/v3'
const oauth='https://oauth2.googleapis.com'
const scopes=['calendar.events.readonly','calendar.calendarlist.readonly'].map(s=>'https://www.googleapis.com/auth/'+s)
const required=twoWay=>twoWay?[...scopes,'https://www.googleapis.com/auth/calendar.events.owned']:scopes
const opaque=value=>createHash('sha256').update(value).digest('base64url')
const random=()=>randomBytes(32).toString('base64url')
const problem=status=>Object.assign(Error('Calendar unavailable'),{calendarStatus:status})

async function request(fetcher,url,init={}){
  const response=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)})
  if(response.status===204)return {}
  const result=await response.json().catch(()=>null)
  if(!response.ok){
    if(result?.error==='invalid_grant')throw problem('reconnect')
    if(response.status===401)throw problem('expired')
    if([404,410].includes(response.status))throw problem('missing')
    if([409,412].includes(response.status))throw problem('conflict')
    const reasons=result?.error?.errors?.map(x=>x.reason)||[]
    if(reasons.includes('accessNotConfigured'))throw problem('disabled')
    if(reasons.includes('insufficientPermissions'))throw problem('reconnect')
    throw problem('unavailable')
  }
  if(!result)throw problem('unavailable')
  return result
}

// The calendar path is server-owned. The client never supplies an API URL,
// calendar ID, guest list or arbitrary event patch.
function primary(fetcher,access){
  const base=api+'/calendars/primary/events'
  const headers={Authorization:'Bearer '+access}
  const write=(method,path,etag,body)=>request(fetcher,base+path,{method,
    headers:{...headers,'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},
    body:body&&JSON.stringify(body)})
  return {
    async list(tag){
      const query=new URLSearchParams({privateExtendedProperty:'kramosSync='+tag,
        singleEvents:false,showDeleted:false,maxResults:2500,
        fields:'nextPageToken,items(id,etag,status,summary,start,end,colorId,recurrence,recurringEventId,originalStartTime,extendedProperties(private),eventType,locked,attendees(self),attendeesOmitted,organizer(self),guestsCanModify)'})
      const items=[]
      do{
        const page=await request(fetcher,base+'?'+query,{headers})
        items.push(...(page.items||[]))
        if(!page.nextPageToken)break
        query.set('pageToken',page.nextPageToken)
      }while(true)
      return items
    },
    async get(id){
      try{return await request(fetcher,base+'/'+encodeURIComponent(id),{headers})}
      catch(e){if(e.calendarStatus==='missing')return null;throw e}
    },
    insert:body=>write('POST','',null,body),
    patch:(id,etag,body)=>write('PATCH','/'+encodeURIComponent(id),etag,body),
    remove:(id,etag)=>write('DELETE','/'+encodeURIComponent(id),etag)
  }
}

function zoneName(zone){
  if(typeof zone!=='string'||zone.length>80)return 'UTC'
  try{return new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone}
  catch{return 'UTC'}
}

async function changeEvent(google,input,mirror){
  const {id,etag,operation,title,start,end}=input
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,1100}$/.test(id))throw problem('invalid')
  const current=await google.get(id)
  if(!current||current.status==='cancelled'||current.etag!==etag)throw problem('conflict')
  if(!canEdit(current)||current.recurrence?.length||
    Object.values(mirror.links).some(link=>link.id===(current.recurringEventId||id)))throw problem('readonly')
  if(operation==='delete')await google.remove(id,current.etag)
  else if(operation==='edit'){
    const allDay=!!current.start.date
    const valid=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&
      (allDay?/^\d{4}-\d\d-\d\d$/.test(s)&&new Date(s).toISOString().startsWith(s):new Date(s).toISOString()===s)
    if(typeof title!=='string'||!title.trim()||title.length>1024||!valid(start)||!valid(end)||end<=start)throw problem('range')
    const time=s=>allDay?{date:s}:{dateTime:s,...(current.start.timeZone?{timeZone:current.start.timeZone}:{})}
    await google.patch(id,current.etag,{summary:title.trim(),start:time(start),end:time(end)})
  }else throw problem('invalid')
  return {status:'connected'}
}

// Query only the displayed range. Replacing its contents reflects edits,
// cancellations and exceptions to recurring events without storing copies.
export async function readEvents(fetcher,access,from,to,mirror=null){
  const managed=new Set(Object.values(mirror?.links||{}).map(link=>link.id))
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
      fields:'nextPageToken,items(id,iCalUID,summary,start,end,htmlLink,status,transparency,colorId,recurringEventId,etag,eventType,locked,attendees(self),attendeesOmitted,organizer(self),guestsCanModify)'
    })))
    batch.forEach((rows,j)=>{
      const calendar=visible[i+j]
      for(const e of rows){
        if(e.status==='cancelled'||!e.id||!e.start||!e.end)continue
        if(calendar.primary&&managed.has(e.recurringEventId||e.id))continue
        const editable=mirror&&calendar.primary&&canEdit(e)
        const start=e.start.dateTime||e.start.date,end=e.end.dateTime||e.end.date
        if(!start||!end)continue
        const id=opaque(JSON.stringify([e.iCalUID||[calendar.id,e.id],start,end]))
        if(events.has(id)&&!calendar.primary)continue
        const link=/^https:\/\/(?:calendar\.google\.com\/|www\.google\.com\/calendar\/)/.test(e.htmlLink)?e.htmlLink:null
        events.set(id,{id,start,end,...(editable?{remoteId:e.id,etag:e.etag}:{}),allDay:!!e.start.date,busy:e.transparency!=='transparent',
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
    await query(`ALTER TABLE kramos.calendar_links ADD COLUMN IF NOT EXISTS mirror text,
      ADD COLUMN IF NOT EXISTS lease text, ADD COLUMN IF NOT EXISTS lease_until timestamptz`)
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
  async function access(user,write,action,retry=true){
    const [row]=await db('SELECT sealed,mirror FROM kramos.calendar_links WHERE owner_id=$1',[user.id])
    if(!row)return {status:'disconnected'}
    const tokens=await unseal(user.id,'tokens',row.sealed)
    const twoWay=!!(tokens.twoWay&&row.mirror)
    if(write&&!twoWay)return {status:'readonly'}
    const mirror=twoWay?await unseal(user.id,'mirror',row.mirror):null
    const run=token=>action(token,mirror,row.mirror)
    try{
      if(tokens.expires>Date.now()+60000){
        try{return await run(tokens.access)}
        catch(error){if(error.calendarStatus!=='expired')throw error}
      }
      const next=await exchange({grant_type:'refresh_token',refresh_token:tokens.refresh})
      next.twoWay=twoWay
      if(next.scope&&!required(twoWay).every(s=>next.scope.split(' ').includes(s)))throw problem('reconnect')
      const updated=await db('UPDATE kramos.calendar_links SET sealed=$2 WHERE owner_id=$1 AND sealed=$3 RETURNING owner_id',
        [user.id,await seal(user.id,'tokens',next),row.sealed])
      // A simultaneous calendar read can rotate the same token first. Use
      // the current grant, including any changes to access on another device.
      if(!updated.length)return retry?access(user,write,action,false):{status:'retry',twoWay}
      return await run(next.access)
    }catch(e){
      return {status:e.calendarStatus==='expired'?'reconnect':e.calendarStatus||'unavailable',twoWay}
    }
  }
  return {
    async enabled(user){
      const [row]=await db('SELECT mirror IS NOT NULL AS enabled FROM kramos.calendar_links WHERE owner_id=$1',[user.id])
      return !!row?.enabled
    },
    async start(user,input={}){
      const twoWay=input.twoWay===true,zone=zoneName(input.timeZone)
      const state=random(),verifier=random()
      const params=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',
        scope:['openid','email',...required(twoWay)].join(' '),prompt:'consent',access_type:'offline',
        state,code_challenge:opaque(verifier),code_challenge_method:'S256'})
      return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+params,
        cookie:await seal(user.id,'challenge',{state,verifier,twoWay,zone,until:Date.now()+600000})}
    },
    async finish(user,cookie,params,workspace){
      if(!cookie)return 'invalid'
      const challenge=await unseal(user.id,'challenge',cookie)
      if(challenge.until<Date.now()||challenge.state!==params.get('state'))return 'invalid'
      if(!params.get('code')||params.has('error'))return 'cancelled'
      const tokens=await exchange({code:params.get('code'),grant_type:'authorization_code',
        redirect_uri:redirect,code_verifier:challenge.verifier})
      tokens.twoWay=challenge.twoWay===true
      if(!tokens.refresh||!required(tokens.twoWay).every(s=>tokens.scope?.split(' ').includes(s)))return 'permissions'
      const identity=await request(fetcher,'https://openidconnect.googleapis.com/v1/userinfo',
        {headers:{Authorization:'Bearer '+tokens.access}})
      if(identity.email_verified!==true||!user.email||identity.email?.toLowerCase()!==user.email.toLowerCase())return 'mismatch'
      const mirror=tokens.twoWay?initialMirror((await workspace(user.id,-1)).data.tasks,challenge.zone):null
      // A renewed grant keeps the original links and pending changes.
      // A stale read-only callback cannot silently discard a newer two-way
      // grant, its event mappings, or any not-yet-synced task changes.
      const saved=await db(`INSERT INTO kramos.calendar_links(owner_id,sealed,mirror) VALUES ($1,$2,$3)
        ON CONFLICT(owner_id) DO UPDATE SET sealed=excluded.sealed,
        mirror=coalesce(calendar_links.mirror,excluded.mirror),lease=NULL,lease_until=NULL
        WHERE calendar_links.mirror IS NULL OR excluded.mirror IS NOT NULL RETURNING owner_id`,
        [user.id,await seal(user.id,'tokens',tokens),mirror&&await seal(user.id,'mirror',mirror)])
      return saved.length?'connected':'reconnect'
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
    read(user,from,to){
      return access(user,false,async(token,mirror)=>({
        ...await readEvents(fetcher,token,from,to,mirror),twoWay:!!mirror,zone:mirror?.zone
      }))
    },
    change(user,input){
      return access(user,true,(token,mirror)=>changeEvent(primary(fetcher,token),input,mirror))
    },
    sync(user,workspace,choice){
      return access(user,true,async(token,mirror,sealed)=>{
        const lease=random()
        const acquired=await db(`UPDATE kramos.calendar_links SET lease=$2,lease_until=now()+interval '90 seconds'
          WHERE owner_id=$1 AND mirror=$3 AND (lease_until IS NULL OR lease_until<now()) RETURNING owner_id`,
          [user.id,lease,sealed])
        if(!acquired.length)return {status:'retry',twoWay:true}
        try{
          const state=structuredClone(mirror)
          const result=await reconcile({owner:user.id,workspace,state,google:primary(fetcher,token),choice})
          const next=JSON.stringify(state)===JSON.stringify(mirror)?sealed:await seal(user.id,'mirror',state)
          const saved=await db(`UPDATE kramos.calendar_links SET mirror=$3,lease=NULL,lease_until=NULL
            WHERE owner_id=$1 AND lease=$2 RETURNING owner_id`,[user.id,lease,next])
          if(!saved.length)return {status:'retry',twoWay:true}
          return {status:'connected',twoWay:true,linked:Object.keys(state.links).length,...result}
        }catch(e){
          await db('UPDATE kramos.calendar_links SET lease=NULL,lease_until=NULL WHERE owner_id=$1 AND lease=$2',[user.id,lease])
          throw e
        }
      })
    }
  }
}
