import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {googleAccounts,verifyGoogle} from '../server/google.mjs'
import {cloudHandler} from '../server/cloud.mjs'

test('Google login reuses an existing verified account, isolates subjects and revokes sessions',async()=>{
  const db=new PGlite()
  try{
    await db.exec(`CREATE SCHEMA neon_auth;
      CREATE TABLE neon_auth."user" (id text PRIMARY KEY, email text, "emailVerified" boolean);
      INSERT INTO neon_auth."user" VALUES ('original','Alice@gmail.com',true),('other','other@gmail.com',false)`)
    const google=googleAccounts(async(q,args)=>(await db.query(q,args)).rows)
    const token=await google.signIn({subject:'alice',email:'alice@gmail.com'})
    assert.deepEqual(await google.session(token),{id:'original',email:'alice@gmail.com'})
    assert.equal(await google.signIn({subject:'different',email:'alice@gmail.com'}),null)
    assert.equal(await google.signIn({subject:'alice',email:'different@gmail.com'}),null)
    assert.equal(await google.signIn({subject:'alice',email:'alice@gmail.com'},'not-original'),null)
    assert.equal(await google.signIn({subject:'unexpected',email:'unexpected@gmail.com'},'original'),null)
    assert.equal((await db.query("SELECT subject FROM kramos.google_accounts WHERE subject='unexpected'")).rows.length,0)
    const first=await google.signIn({subject:'new',email:'other@gmail.com'})
    assert.equal((await google.session(first)).id,'google:new')
    assert.equal(await google.emailOwner({email:'other@gmail.com',id:'email-user'}),'google:new')
    await google.revoke(token)
    assert.equal(await google.session(token),undefined)
    await db.exec("UPDATE kramos.google_sessions SET expires_at=now()-interval '1 minute'")
    assert.equal(await google.session(first),undefined)
  }finally{await db.close()}
})

test('missing Google configuration keeps the email flow available without issuing a Google cookie',async()=>{
  const origin='https://kramos.vercel.app'
  const handler=cloudHandler({origin,authUrl:'https://invalid.example',workspace:async()=>{},
    auth:async()=>Response.json({ok:true})})
  const post=body=>handler(new Request(origin+'/api/cloud',{method:'POST',
    headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}))
  const options=await post({action:'google-options'})
  assert.deepEqual(await options.json(),{enabled:false})
  assert.equal(options.headers.has('set-cookie'),false)
  assert.equal((await post({action:'send',email:'test@example.invalid'})).status,200)
})

test('verified sign-in issues only an HTTP-only cookie and binds sync to the server session',async()=>{
  const origin='https://kramos.vercel.app'
  const google={signIn:async()=> 'session',session:async key=>key==='session'?{id:'original',email:'alice@gmail.com'}:null}
  let nonce
  const handler=cloudHandler({origin,google,googleClientId:'app',authUrl:'https://invalid.example',
    verify:async(token,audience,challenge)=>token==='verified'&&audience==='app'&&challenge===nonce?{subject:'alice',email:'alice@gmail.com'}:null,
    workspace:async id=>{assert.equal(id,'original');return {revision:1}}})
  const post=(body,cookie='')=>handler(new Request(origin+'/api/cloud',{method:'POST',
    headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)}))
  const options=await post({action:'google-options'})
  nonce=(await options.json()).nonce
  const challenge=options.headers.get('set-cookie').split(';')[0]
  const valid={action:'google',credential:'verified'}
  assert.equal((await post(valid)).status,401)
  assert.equal((await post({...valid,credential:'wrong'},challenge)).status,401)
  const response=await post(valid,challenge)
  assert.deepEqual(await response.json(),{ok:true})
  const cookie=response.headers.getSetCookie().find(c=>c.startsWith('__Host-kramos-google='))
  assert.match(cookie,/Secure; HttpOnly; SameSite=Lax; Max-Age=2592000/)
  const session=cookie.split(';')[0]
  assert.equal((await post({action:'sync',account:'someone-else',revision:0},session)).status,401)
  assert.equal((await post({action:'open'},session)).status,200)
  assert.equal(await verifyGoogle('invalid','app',nonce),null)
})
