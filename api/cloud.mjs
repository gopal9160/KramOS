import {neon} from '@neondatabase/serverless'
import {database} from '../server/workspaces.mjs'
import {cloudHandler} from '../server/cloud.mjs'
import {googleAccounts} from '../server/google.mjs'
import {googleCalendar} from '../server/calendar.mjs'

const sql=process.env.DATABASE_URL&&neon(process.env.DATABASE_URL)
const query=(text,params=[])=>sql.query(text,params)
const origin=process.env.KRAMOS_ORIGIN||'https://kramos.vercel.app'
export default {fetch:cloudHandler({
  origin,
  calendar:googleCalendar({origin,query:sql&&query,clientId:process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim(),
    secret:process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim(),key:process.env.KRAMOS_CALENDAR_KEY?.trim()}),
  authUrl:process.env.NEON_AUTH_BASE_URL||process.env.VITE_NEON_AUTH_URL,
  workspace:sql&&database(query),
  google:sql&&googleAccounts(query),
  googleClientId:process.env.GOOGLE_CLIENT_ID
})}
