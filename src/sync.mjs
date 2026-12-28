import {MemoryStore,mergeWork,snapshot,validateWorkspace,equal} from './cloudData.mjs'

// One writer per tab. The database rejects a stale revision atomically.
// Preserve edits made while a request is in flight and retry them in order.
export class WorkspaceSync{
  constructor({initial,request,notify,editing=()=>false}){
    this.request=request
    this.notify=notify
    this.editing=editing
    this.base=initial
    this.store=new MemoryStore()
    this.store.replace(validateWorkspace(initial.data))
    this.status='Synced'
    this.dirty=false
    this.stopped=false
  }
  report(status,remote=false){
    this.status=status
    this.notify(status,remote)
  }
  stop(){
    clearTimeout(this.timer)
    this.stopped=true
  }
  changed(){
    this.dirty=true
    if(this.conflict)return
    this.report('Saving…')
    clearTimeout(this.timer)
    this.timer=setTimeout(()=>this.flush(),650)
  }
  async flush(manual=false){
    if(this.stopped||this.conflict||this.busy)return
    if(!this.dirty&&!manual&&this.editing()){
      this.deferred=true
      return
    }
    this.deferred=false
    clearTimeout(this.timer)
    this.busy=true
    const sent=this.dirty?snapshot(this.store):null
    try{
      const response=await this.request(this.base.revision,sent)
      if(this.stopped)return
      if(response.saved){
        this.base={revision:response.revision,data:sent}
        this.dirty=!equal(sent,snapshot(this.store))
      }else if(response.data){
        validateWorkspace(response.data)
        // A stale write can also return remote data. Advancing our base while
        // a form still holds an older copy would bypass the conflict review.
        if(!manual&&this.editing()){
          this.deferred=true
          if(this.dirty)this.report('Sync pending')
          return
        }
        const current=snapshot(this.store)
        const {data,conflicts}=this.dirty?mergeWork(this.base.data,current,response.data):{data:response.data,conflicts:[]}
        if(conflicts.length){
          this.conflict=response
          this.report('Review changes')
          return
        }
        this.accept(response,data,current)
      }
      if(this.dirty)this.changed()
      else this.report('Synced')
    }catch(error){
      if(!this.stopped)this.report(error.status===401?'Sign in again':error.status===413?'Workspace too large':this.dirty?'Unsynced':'Offline')
    }finally{this.busy=false}
  }
  accept(remote,data,current){
    this.base=remote
    this.dirty=!equal(remote.data,data)
    if(!equal(current,data)){
      this.store.replace(data)
      this.report(this.dirty?'Saving…':'Synced',true)
    }
  }
  resolve(prefer){
    const remote=this.conflict
    if(!remote)return
    const current=snapshot(this.store)
    const {data}=mergeWork(this.base.data,current,remote.data,prefer)
    this.conflict=null
    this.accept(remote,data,current)
    if(this.dirty)this.changed()
    else this.report('Synced')
  }
}
