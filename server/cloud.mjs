import {handleAuthRequest,NEON_AUTH_SESSION_COOKIE_NAME as tokenName} from '@neon/auth/server'
import {maxSyncBytes,validateWorkspace} from '../src/cloudData.mjs'
import {lifetime,randomToken,verifyGoogle} from './google.mjs'

const googleCookie='__Host-kramos-google'
const challengeCookie='__Host-kramos-nonce'

export function cloudHandler({authUrl,origin,workspace,auth=handleAuthRequest,google,googleClientId,verify=verifyGoogle}){
  return async function handle(request){
    const headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
    const respond=(data,status=200)=>Response.json(data,{status,headers})
    if(request.method!=='POST')return respond({},405)
    if(request.headers.get('origin')!==origin||request.headers.get('content-type')!=='application/json')return respond({},403)
    if(!authUrl||!workspace)return respond({},503)
    const raw=await request.text()
    if(Buffer.byteLength(raw)>maxSyncBytes)return respond({},413)
    let input
    try{input=JSON.parse(raw)}catch{return respond({},400)}
    const {action,email,otp,account,revision,data}=input??{}
    const cookies=request.headers.get('cookie')?.split(/;\s*/)||[]
    const cookie=name=>cookies.find(c=>c.startsWith(name+'='))?.slice(name.length+1)
    const setCookie=(name,value='',age=0)=>headers.append('Set-Cookie',name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)
    const sessionCookie=cookies.find(c=>c.startsWith(tokenName+'='))
    const googleToken=cookie(googleCookie)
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
      if(action==='google-options'){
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
        const token=await google.signIn(identity,account)
        if(!token)return respond({},409)
        if(googleToken)await google.revoke(googleToken)
        if(sessionCookie)setCookie(tokenName)
        setCookie(googleCookie,token,lifetime)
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
      if(!['open','sync'].includes(action))return respond({},400)
      let user
      if(googleToken&&google){
        user=await google.session(googleToken)
        if(!user)return respond({},401)
      }else{
        if(!sessionCookie)return respond({},401)
        const session=await upstream('get-session')
        if(!session.ok)return respond({},session.status===401?401:503)
        user=(await session.json())?.user
        if(!user?.id||!user.emailVerified)return respond({},401)
        if(google&&googleClientId)user.id=await google.emailOwner(user)
      }
      if(action==='open'){
        const state=await workspace(user.id,-1)
        return respond({...state,user:{id:user.id,email:user.email}})
      }
      // The supplied ID can only reject an account switch in another tab.
      // All SQL is scoped to the identity returned by the auth service.
      if(account!==user.id)return respond({},401)
      if(!Number.isSafeInteger(revision)||revision<0)return respond({},400)
      if(data!=null){
        try{validateWorkspace(data)}catch{return respond({},422)}
      }
      return respond(await workspace(user.id,revision,data))
    }catch{return respond({},503)}
  }
}
