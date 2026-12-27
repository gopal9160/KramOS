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
    async revoke(token){
      await ready()
      await query('DELETE FROM kramos.google_sessions WHERE token_hash=$1',[digest(token)])
    }
  }
}
