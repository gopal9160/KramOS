import {createHash,randomBytes} from 'node:crypto'
import {createRemoteJWKSet,jwtVerify} from 'jose'

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
export const lifetime=30*24*60*60
export const randomToken=()=>randomBytes(32).toString('base64url')
const digest=token=>createHash('sha256').update(token).digest('hex')

export async function verifyGoogle(credential,clientId,nonce){
  if(!clientId||!nonce||typeof credential!=='string'||credential.length>10000)return null
  try{
    const {payload}=await jwtVerify(credential,keys,{
      algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],
      audience:clientId,requiredClaims:['exp','iat','sub','nonce'],maxTokenAge:'10m'
    })
    if(payload.nonce!==nonce||!payload.sub||typeof payload.email!=='string'||payload.email_verified!==true)return null
    if(payload.azp&&payload.azp!==clientId)return null
    const email=payload.email.toLowerCase()
    // Google is authoritative for Gmail and hosted Workspace addresses only.
    if(!email.endsWith('@gmail.com')&&!payload.hd)return null
    return {subject:payload.sub,email}
  }catch{return null}
}

// Use the registered web callback for sign-in without loading a third-party
// frame. The Calendar grant and its stored refresh token are never used here.
export function googleRedirect({origin,clientId,secret,fetcher=fetch}){
  if(!clientId||!secret)return null
  const redirectUri=origin+'/api/cloud'
  return {
    start(){
      const state='signin.'+randomToken(),verifier=randomToken(),nonce=randomToken()
      const params=new URLSearchParams({
        client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:'openid email',
        prompt:'select_account',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method:'S256'
      })
      return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+params,
        cookie:[state,verifier,nonce,Date.now()+600000].join('~')}
    },
    async finish(cookie,params,verify=verifyGoogle){
      const [state,verifier,nonce,expires]=(cookie||'').split('~')
      if(!verifier||!nonce||!(Number(expires)>Date.now())||state!==params.get('state'))return {error:'expired'}
      if(params.get('error')==='access_denied')return {error:'cancelled'}
      if(params.has('error')||!params.get('code'))return {error:'failed'}
      const response=await fetcher('https://oauth2.googleapis.com/token',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        body:new URLSearchParams({
          client_id:clientId,client_secret:secret,redirect_uri:redirectUri,
          code:params.get('code'),code_verifier:verifier,grant_type:'authorization_code'
        })
      })
      if(!response.ok)return {error:'failed'}
      const {id_token}=await response.json()
      const identity=await verify(id_token,clientId,nonce)
      return identity?{identity}:{error:'identity'}
    }
  }
}

export function googleAccounts(query){
  let setup
  async function prepare(){
    await query('CREATE SCHEMA IF NOT EXISTS kramos')
    await query(`CREATE TABLE IF NOT EXISTS kramos.google_accounts(
      subject text PRIMARY KEY,
      email text UNIQUE NOT NULL,
      owner_id text UNIQUE NOT NULL
    )`)
    await query(`CREATE TABLE IF NOT EXISTS kramos.google_sessions(
      token_hash text PRIMARY KEY,
      subject text NOT NULL REFERENCES kramos.google_accounts(subject),
      expires_at timestamptz NOT NULL
    )`)
    await query('ALTER TABLE kramos.google_accounts ENABLE ROW LEVEL SECURITY')
    await query('ALTER TABLE kramos.google_sessions ENABLE ROW LEVEL SECURITY')
  }
  async function ready(){
    setup??=prepare().catch(error=>{setup=null;throw error})
    await setup
  }
  return {
    async signIn({subject,email},expectedOwner){
      await ready()
      // Reuse the verified Neon user's original ID on first Google login.
      // Later logins must match the stable Google subject as well as the email.
      await query(`WITH candidate AS (
        SELECT COALESCE(
          (SELECT id::text FROM neon_auth."user" WHERE lower(email)=$2 AND "emailVerified"=true),
          'google:'||$1::text) AS owner_id
        )
        INSERT INTO kramos.google_accounts(subject,email,owner_id)
        SELECT $1,$2,owner_id FROM candidate
        WHERE $3::text IS NULL OR owner_id=$3
        ON CONFLICT DO NOTHING`,[subject,email,expectedOwner||null])
      await query('DELETE FROM kramos.google_sessions WHERE expires_at<=now()')
      const token=randomToken()
      const rows=await query(`INSERT INTO kramos.google_sessions(token_hash,subject,expires_at)
        SELECT $1,subject,now()+interval '30 days' FROM kramos.google_accounts
        WHERE subject=$2 AND email=$3 AND ($4::text IS NULL OR owner_id=$4)
        RETURNING subject`,[digest(token),subject,email,expectedOwner||null])
      return rows.length?token:null
    },
    async session(token){
      await ready()
      const [account]=await query(`SELECT a.owner_id AS id,a.email
        FROM kramos.google_sessions s JOIN kramos.google_accounts a USING(subject)
        WHERE s.token_hash=$1 AND s.expires_at>now()`,[digest(token)])
      return account
    },
    async emailOwner(user){
      await ready()
      // A Google-first account may later sign in by verified email.
      const [link]=await query('SELECT owner_id FROM kramos.google_accounts WHERE email=$1',[user.email.toLowerCase()])
      return link?.owner_id?.startsWith('google:')?link.owner_id:user.id
    },
    async erase(user,authId,revision){
      await ready()
      const [calendar]=await query("SELECT to_regclass('kramos.calendar_links') IS NOT NULL AS present")
      const cleanup=calendar.present?'calendar AS (DELETE FROM kramos.calendar_links WHERE owner_id IN (SELECT owner FROM removed)),':''
      // All deletes depend on the same verified identity. Any constraint error rolls back the entire statement.
      const rows=await query(`WITH current_work AS (
        SELECT revision FROM kramos.workspaces WHERE owner_id=$1 FOR UPDATE
      ), removed AS (
        DELETE FROM neon_auth."user" u WHERE u.id::text=$2 AND lower(u.email)=$3 AND u."emailVerified"=true
        AND coalesce((SELECT owner_id FROM kramos.google_accounts WHERE email=$3),u.id::text)=$1
        AND coalesce((SELECT revision FROM current_work),0)=$4
        RETURNING $1::text AS owner
      ), codes AS (
        DELETE FROM neon_auth.verification WHERE identifier IN
          ('sign-in-otp-'||$3,'email-verification-otp-'||$3,'forget-password-otp-'||$3)
          AND EXISTS (SELECT 1 FROM removed)
      ), ${cleanup} sessions AS (
        DELETE FROM kramos.google_sessions WHERE subject IN
          (SELECT subject FROM kramos.google_accounts WHERE owner_id IN (SELECT owner FROM removed))
      ), accounts AS (DELETE FROM kramos.google_accounts WHERE owner_id IN (SELECT owner FROM removed)),
      work AS (DELETE FROM kramos.workspaces WHERE owner_id IN (SELECT owner FROM removed))
      SELECT owner FROM removed`,[user.id,authId,user.email.toLowerCase(),revision])
      return rows.length===1
    },
    async revoke(token){
      await ready()
      await query('DELETE FROM kramos.google_sessions WHERE token_hash=$1',[digest(token)])
    }
  }
}
