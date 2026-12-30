import {handleAuthRequest,NEON_AUTH_SESSION_COOKIE_NAME as tokenName} from '@neon/auth/server'
import {maxSyncBytes,validateWorkspace} from '../src/cloudData.mjs'
import {lifetime,randomToken,verifyGoogle} from './google.mjs'

const googleCookie='__Host-kramos-google'
const challengeCookie='__Host-kramos-nonce'
const calendarCookie='__Host-kramos-calendar'
const loginCookie='__Host-kramos-login'

export function cloudHandler({authUrl,origin,workspace,auth=handleAuthRequest,google,googleClientId,calendar,redirect,verify=verifyGoogle}){
  return async function handle(request){
    const headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
    const respond=(data,status=200)=>Response.json(data,{status,headers})
    const params=new URL(request.url).searchParams
    const loginReturn=request.method==='GET'&&params.get('state')?.startsWith('signin.')
    const callback=loginReturn||(request.method==='GET'&&calendar&&params.has('state'))
    if(!callback&&request.method!=='POST')return respond({},405)
    if(!callback&&(request.headers.get('origin')!==origin||request.headers.get('content-type')!=='application/json'))return respond({},403)
    if(!authUrl||!workspace)return respond({},503)
    const raw=callback?'{}':await request.text()
    if(Buffer.byteLength(raw)>maxSyncBytes)return respond({},413)
    let input
    try{input=JSON.parse(raw)}catch{return respond({},400)}
    const {action,email,otp,account,revision,data}=input??{}
    const cookies=request.headers.get('cookie')?.split(/;\s*/)||[]
    const cookie=name=>cookies.find(c=>c.startsWith(name+'='))?.slice(name.length+1)
    const setCookie=(name,value='',age=0)=>headers.append('Set-Cookie',name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)
    const sessionCookie=cookies.find(c=>c.startsWith(tokenName+'='))
    const googleToken=cookie(googleCookie)
    function back(status){
      setCookie(loginReturn?loginCookie:calendarCookie)
      headers.set('Referrer-Policy','no-referrer')
      headers.set('Location',origin+(loginReturn?'/?login='+encodeURIComponent(status):'/?calendar='+encodeURIComponent(status)+'#calendar'))
      return new Response(null,{status:303,headers})
    }
    async function signIn(identity,expectedAccount){
      const token=await google.signIn(identity,expectedAccount)
      if(!token)return false
      if(googleToken)await google.revoke(googleToken)
      if(sessionCookie)setCookie(tokenName)
      setCookie(googleCookie,token,lifetime)
      return true
    }
    const denied=()=>callback?back('invalid'):respond({},401)
    async function upstream(path,body){
      const req=new Request(origin+'/api/cloud'+(path==='get-session'?'?disableCookieCache=true':''),{
        method:body?'POST':'GET',headers:{origin,'content-type':'application/json',cookie:sessionCookie||''},
        body:body?JSON.stringify(body):undefined
      })
      const response=await auth(authUrl,req,path)
      for(const cookie of response.headers.getSetCookie()){
        if(!cookie.startsWith(tokenName+'='))continue
        const pair=cookie.split(';')[0]
        const maxAge=cookie.match(/;\s*max-age=(-?\d+)/i)?.[1]
        headers.append('Set-Cookie',pair+'; Path=/; Secure; HttpOnly; SameSite=Lax'+(maxAge?'; Max-Age='+maxAge:''))
      }
      return response
    }
    try{
      if(loginReturn){
        if(!redirect||!google)return back('failed')
        const result=await redirect.finish(cookie(loginCookie),params,verify)
        if(result.error)return back(result.error)
        return back(await signIn(result.identity)?'success':'conflict')
      }
      if(action==='google-start'){
        if(!redirect||!google)return respond({},503)
        const {url,cookie}=redirect.start()
        setCookie(loginCookie,cookie,600)
        return respond({url})
      }
      if(action==='google-options'){
        if(input.preferRedirect&&google&&redirect)return respond({enabled:true,redirect:true})
        if(!google||!googleClientId)return respond({enabled:false})
        const nonce=randomToken()
        setCookie(challengeCookie,nonce,600)
        return respond({enabled:true,clientId:googleClientId,nonce})
      }
      if(action==='google'){
        if(!google||!googleClientId)return respond({},503)
        const nonce=cookie(challengeCookie)
        setCookie(challengeCookie)
        if(!nonce)return respond({},401)
        const identity=await verify(input.credential,googleClientId,nonce)
        if(!identity)return respond({},401)
        if(!await signIn(identity,account))return respond({},409)
        return respond({ok:true})
      }
      if(action==='send'||action==='verify'){
        if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return respond({},400)
        if(action==='verify'&&(typeof otp!=='string'||!/^\d{4,10}$/.test(otp)))return respond({},400)
        const result=action==='send'?await upstream('email-otp/send-verification-otp',{email,type:'sign-in'}):
          await upstream('sign-in/email-otp',{email,otp})
        if(!result.ok)return respond({},result.status===429?429:result.status>=500?503:400)
        if(action==='verify'&&!headers.has('Set-Cookie'))return respond({},503)
        if(action==='verify'&&googleToken){
          await google.revoke(googleToken)
          setCookie(googleCookie)
        }
        return respond({ok:true})
      }
      if(action==='logout'){
        if(googleToken){
          await google.revoke(googleToken)
          setCookie(googleCookie)
        }
        if(sessionCookie){
          const response=await upstream('sign-out',{})
          if(!response.ok&&response.status!==401)return respond({},503)
        }
        setCookie(tokenName)
        return respond({ok:true})
      }
      if(!callback&&!['open','sync','calendar-start','calendar-read','calendar-sync','calendar-change','calendar-disconnect'].includes(action))return respond({},400)
      let user
      if(googleToken&&google){
        user=await google.session(googleToken)
        if(!user)return denied()
      }else{
        if(!sessionCookie)return denied()
        const session=await upstream('get-session')
        if(!session.ok)return session.status===401?denied():callback?back('unavailable'):respond({},503)
        user=(await session.json())?.user
        if(!user?.id||!user.emailVerified)return denied()
        if(google&&googleClientId)user.id=await google.emailOwner(user)
      }
      if(callback)return back(await calendar.finish(user,cookie(calendarCookie),params,workspace))
      if(action==='open'){
        const state=await workspace(user.id,-1)
        // Calendar failures must not prevent access to the main workspace.
        const twoWay=await calendar?.enabled?.(user).catch(()=>false)
        return respond({...state,twoWay,user:{id:user.id,email:user.email}})
      }
      // The supplied ID can only reject an account switch in another tab.
      // All SQL is scoped to the identity returned by the auth service.
      if(account!==user.id)return respond({},401)
      if(action.startsWith('calendar-')){
        if(!calendar)return respond({status:'unconfigured'})
        if(action==='calendar-start'){
          const {url,cookie}=await calendar.start(user,input)
          setCookie(calendarCookie,cookie,600)
          return respond({url})
        }
        if(action==='calendar-sync')return respond(await calendar.sync(user,workspace,input.choice))
        if(action==='calendar-change')return respond(await calendar.change(user,input))
        if(action==='calendar-disconnect')return respond(await calendar.disconnect(user))
        return respond(await calendar.read(user,input.from,input.to))
      }
      if(!Number.isSafeInteger(revision)||revision<0)return respond({},400)
      if(data!=null){
        try{validateWorkspace(data)}catch{return respond({},422)}
      }
      return respond(await workspace(user.id,revision,data))
    }catch{return callback?back('unavailable'):respond({},503)}
  }
}
