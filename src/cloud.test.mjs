import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {database} from '../server/workspaces.mjs'
import {cloudHandler} from '../server/cloud.mjs'
import {MemoryStore,snapshot,mergeWork,fitsSync} from './cloudData.mjs'
import {WorkspaceSync} from './sync.mjs'

const empty=()=>snapshot(new MemoryStore())
test('account imports count the UTF-8 size of the full sync request',()=>{
  assert(fitsSync({...empty(),profile:'A'.repeat(2000000)},'a',0))
  assert(!fitsSync({...empty(),profile:'é'.repeat(2000000)},'a',0))
})
test('remote data received during editing cannot silently replace the editing base',async()=>{
  let editing=true
  const sync=new WorkspaceSync({initial:{revision:1,data:data('old')},editing:()=>editing,
    request:async()=>({revision:2,data:data('other device')}),notify(){}})
  try{
    sync.store.replace({...data('old'),profile:'New name'})
    sync.changed()
    await sync.flush()
    assert(sync.deferred)
    assert.equal(sync.base.revision,1)
    assert.equal(snapshot(sync.store).tasks[0].title,'old')
    sync.store.replace({...data('my edit'),profile:'New name'})
    editing=false
    await sync.flush(true)
    assert.equal(sync.status,'Review changes')
    sync.resolve('remote')
    assert.deepEqual(snapshot(sync.store),{...data('other device'),profile:'New name'})
  }finally{sync.stop()}
})
const data=title=>({...empty(),tasks:[{id:'one',title}]})
test('the same record with reordered properties imports without a conflict',()=>{
  const item={id:1,title:'Plan',subtasks:[{id:2,title:'One',done:false}]}
  const copy={title:'Plan',id:1,subtasks:[{done:false,title:'One',id:2}]}
  const merge=task=>mergeWork(empty(),{...empty(),tasks:[item]},{...empty(),tasks:[task]})
  assert.deepEqual(merge(copy).conflicts,[])
  assert.deepEqual(merge({...copy,title:'Review'}).conflicts,['tasks'])
})
test('a remote refresh does not reorder the local list after an unrelated edit',()=>{
  const rows=[{id:'a',title:'a'},{id:'b',title:'b'}]
  const base={...empty(),tasks:rows}
  const mine={...base,profile:'Test'}
  const remote={...base,tasks:[...rows].reverse()}
  assert.deepEqual(mergeWork(base,mine,remote).data.tasks,remote.tasks)
})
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
