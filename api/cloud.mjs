import {neon} from '@neondatabase/serverless'
import {database} from '../server/workspaces.mjs'
import {cloudHandler} from '../server/cloud.mjs'
import {googleAccounts,googleRedirect} from '../server/google.mjs'
import {googleCalendar} from '../server/calendar.mjs'
import {deletionReady,supportInbox} from '../server/account.mjs'

const sql=process.env.DATABASE_URL&&neon(process.env.DATABASE_URL)
const query=(text,params=[])=>sql.query(text,params)
const origin=process.env.KRAMOS_ORIGIN?.trim()||'https://kramos.vercel.app'
const webClient={origin,clientId:process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim(),
  secret:process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim()}
export default {fetch:cloudHandler({
  origin,
  support:sql&&supportInbox(query),
  supportEmail:process.env.KRAMOS_SUPPORT_EMAIL?.trim(),
  deletionEnabled:()=>deletionReady(query,process.env.NEON_PROJECT_ID),
  redirect:googleRedirect(webClient),
  calendar:googleCalendar({...webClient,query:sql&&query,key:process.env.KRAMOS_CALENDAR_KEY?.trim()}),
  authUrl:process.env.NEON_AUTH_BASE_URL||process.env.VITE_NEON_AUTH_URL,
  workspace:sql&&database(query),
  google:sql&&googleAccounts(query),
  googleClientId:process.env.GOOGLE_CLIENT_ID?.trim()
})}
