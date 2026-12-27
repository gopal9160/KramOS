import {neon} from '@neondatabase/serverless'
import {database} from '../server/workspaces.mjs'
import {cloudHandler} from '../server/cloud.mjs'
import {googleAccounts} from '../server/google.mjs'

const sql=process.env.DATABASE_URL&&neon(process.env.DATABASE_URL)
const query=(text,params=[])=>sql.query(text,params)
export default {fetch:cloudHandler({
  origin:process.env.KRAMOS_ORIGIN||'https://kramos.vercel.app',
  authUrl:process.env.NEON_AUTH_BASE_URL||process.env.VITE_NEON_AUTH_URL,
  workspace:sql&&database(query),
  google:sql&&googleAccounts(query),
  googleClientId:process.env.GOOGLE_CLIENT_ID
})}
