import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {database} from '../server/workspaces.mjs'
import {cloudHandler} from '../server/cloud.mjs'
import {MemoryStore,snapshot,mergeWork} from './cloudData.mjs'
import {WorkspaceSync} from './sync.mjs'

const empty=()=>snapshot(new MemoryStore())
const data=title=>({...empty(),tasks:[{id:'one',title}]})
test('Postgres enforces conditional writes and API scopes queries to the authenticated user',async()=>{
  const db=new PGlite()
  try{
    const workspace=database(async(q,args)=>(await db.query(q,args)).rows)
    const origin='https://kramos.vercel.app'
    const handler=cloudHandler({origin,authUrl:'https://example.invalid',workspace,auth:async(_,request,path)=>{
      assert.equal(path,'get-session')
      const id=request.headers.get('cookie').split('=').at(-1)
      return Response.json({user:{id,emailVerified:id!=='unverified'}})
    }})
    const post=(id,body={},domain=origin)=>handler(new Request(origin+'/api/cloud',{method:'POST',
      headers:{origin:domain,'content-type':'application/json',cookie:id?'__Secure-neon-auth.session_token='+id:''},
      body:JSON.stringify({action:'sync',account:id,revision:0,...body})}))
    assert.equal((await post(null)).status,401)
    assert.equal((await post('unverified')).status,401)
    assert.equal((await post('a',{},'https://invalid.example')).status,403)
    assert.equal((await post('a',{data:{}})).status,422)
    assert.equal((await (await post('a',{data:data('A')})).json()).revision,1)
    assert.equal((await post('b',{account:'a',data:data('B')})).status,401)
    assert.deepEqual((await (await post('b',{action:'open'})).json()).data,empty())
    const stale=await (await post('a',{data:data('B')})).json()
    assert.deepEqual(stale.data,data('A'))
    const result=await Promise.all(['C','D'].map(async title=>(await post('a',{revision:1,data:data(title)})).json()))
    assert.equal(result.filter(r=>r.saved).length,1)
    assert.deepEqual(await (await post('a',{revision:2})).json(),{revision:2})
  }finally{await db.close()}
})

test('merge preserves distinct changes, check-ins and intentional deletions',()=>{
  const base=data('A')
  const key='habits.Mon Dec 14 2026'
  const mine={...empty(),[key]:[1]}
  const theirs={...base,notes:[{id:'note',title:'New'}],[key]:[2]}
  assert.deepEqual(mergeWork(base,mine,theirs),{data:{...mine,notes:theirs.notes,[key]:[1,2]},conflicts:[]})
  assert.equal(mergeWork(base,mine,data('Edited')).conflicts.length,1)
})
test('edits made during a save stay pending until the next write',async()=>{
  const sync=new WorkspaceSync({initial:{revision:0,data:empty()},request:async revision=>{
    if(!revision)sync.store.replace(data('two'))
    return {saved:true,revision:revision+1}
  },notify(){}})
  sync.store.replace(data('one'))
  sync.changed()
  await sync.flush()
  assert(sync.dirty)
  await sync.flush()
  assert.equal(sync.dirty,false)
  assert.deepEqual(sync.base.data,data('two'))
  sync.stop()
})
test('offline error and overlapping edits never silently overwrite a journal',async()=>{
  const entry=body=>({...empty(),journals:[{id:1,body,period:'day'}]})
  let offline=true
  const sync=new WorkspaceSync({initial:{revision:1,data:entry('A')},request:async()=>{
    if(offline)throw Error()
    return {revision:2,data:entry('remote')}
  },notify(){}})
  sync.store.replace(entry('mine'))
  sync.changed()
  await sync.flush()
  assert.equal(sync.status,'Unsynced')
  offline=false
  await sync.flush()
  assert(sync.conflict)
  assert.deepEqual(snapshot(sync.store),entry('mine'))
  sync.resolve('remote')
  assert.deepEqual(snapshot(sync.store),entry('remote'))
  assert(!sync.dirty)
  sync.stop()
})
