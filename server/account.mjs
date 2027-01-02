import {createHash,randomUUID} from 'node:crypto'

// Check metadata only. Require the login and workspace to share the same Neon project.
export async function deletionReady(query,project){
  if(!project)return false
  const [row]=await query(`SELECT current_setting('neon.project_id',true)=$1
    AND has_table_privilege(current_user,'neon_auth."user"','DELETE')
    AND (SELECT count(DISTINCT conrelid) FROM pg_constraint
      WHERE confrelid='neon_auth."user"'::regclass AND confdeltype='c'
      AND conrelid IN ('neon_auth.session'::regclass,'neon_auth.account'::regclass))=2 AS ready`,[project])
  return row?.ready===true
}

export function supportInbox(query){
  let ready
  async function prepare(){
    await query('CREATE SCHEMA IF NOT EXISTS kramos')
    await query(`CREATE TABLE IF NOT EXISTS kramos.support (
      reference uuid PRIMARY KEY, created_at timestamptz DEFAULT now(), category text NOT NULL,
      message text NOT NULL, reply text, bucket text NOT NULL)`)
    await query('ALTER TABLE kramos.support ENABLE ROW LEVEL SECURITY')
    await query('CREATE INDEX IF NOT EXISTS support_bucket ON kramos.support(bucket)')
  }
  async function init(){
    ready??=prepare().catch(e=>{ready=null;throw e})
    await ready
  }
  async function receive(input,request){
    const {category,message,reply=''}=input
    if(!['Bug','Idea','Account','Privacy'].includes(category)||typeof message!=='string'||
      !message.trim()||message.length>2000||typeof reply!=='string'||reply.length>254||
      (reply&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reply)))return {status:400}
    await init()
    const ip=request.headers.get('x-real-ip')||'local'
    const bucket=createHash('sha256').update(ip+'|'+Math.floor(Date.now()/3600000)).digest('hex')
    const reference=randomUUID()
    const rows=await query(`INSERT INTO kramos.support(reference,category,message,reply,bucket)
      SELECT $1,$2,$3,$4,$5 WHERE (SELECT count(*) FROM kramos.support WHERE bucket=$5)<5
      RETURNING reference`,[reference,category,message.trim(),reply||null,bucket])
    return rows.length?{reference}:{status:429}
  }
  receive.inbox=async(reference)=>{
    await init()
    if(reference){
      await query('DELETE FROM kramos.support WHERE reference=$1',[reference])
    }
    return query('SELECT reference,created_at,category,message,reply FROM kramos.support ORDER BY created_at ASC LIMIT 50')
  }
  return receive
}
