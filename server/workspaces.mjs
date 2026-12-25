import {validateWorkspace,MemoryStore,snapshot} from '../src/cloudData.mjs'

// This table is only accessed by the Vercel function, never by a public data API.
// No policies or grants for client roles. The connection must own the table.
export function database(query){
  let ready
  async function prepare(){
    await query('CREATE SCHEMA IF NOT EXISTS kramos')
    await query(`CREATE TABLE IF NOT EXISTS kramos.workspaces (
      owner_id text PRIMARY KEY,
      revision integer NOT NULL CHECK (revision > 0),
      payload text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`)
    await query('ALTER TABLE kramos.workspaces ENABLE ROW LEVEL SECURITY')
  }

  return async function workspace(owner,revision,changes){
    ready??=prepare().catch(error=>{ready=null;throw error})
    await ready
    if(changes){
      const payload=JSON.stringify(validateWorkspace(changes))
      const rows=revision===0?
        await query(`INSERT INTO kramos.workspaces(owner_id,revision,payload)
          VALUES ($1,1,$2) ON CONFLICT DO NOTHING RETURNING revision`,[owner,payload]):
        await query(`UPDATE kramos.workspaces SET revision=revision+1,payload=$2,updated_at=now()
          WHERE owner_id=$1 AND revision=$3 RETURNING revision`,[owner,payload,revision])
      if(rows.length)return {revision:rows[0].revision,saved:true}
    }
    const [row]=await query(`SELECT revision,CASE WHEN revision<>$2 THEN payload END AS payload
      FROM kramos.workspaces WHERE owner_id=$1`,[owner,revision])
    if(!row)return {revision:0,data:snapshot(new MemoryStore())}
    return row.payload?{revision:row.revision,data:JSON.parse(row.payload)}:{revision:row.revision}
  }
}
