import {useEffect,useRef,useState} from 'react'

// Only reconcile committed workspace data. If the browser closes, the server
// still has both versions and will retry the next time KramOS opens.
export function useCalendarSync(account,call){
  const [result,set]=useState({})
  const [enabled,enable]=useState(false)
  const run=useRef(null)
  useEffect(()=>{
    const sync=account?.sync
    if(!enabled||!sync){set({});return}
    let stopped=false,running=false,queued=false,timer,last=0
    async function refresh(choice){
      if(stopped)return
      if(running){queued=true;return}
      if(sync.dirty||sync.conflict)return
      clearTimeout(timer)
      running=true
      last=Date.now()
      set(prev=>({...prev,busy:true}))
      try{
        const data=await call('calendar-sync',{account:account.user.id,choice})
        if(stopped)return
        if(['disconnected','readonly'].includes(data.status))enable(false)
        set({...data,checkedAt:new Date()})
        if(data.changed)await sync.flush()
        if(!stopped&&(data.wrote||data.changed))window.dispatchEvent(new Event('google-events'))
        if(!stopped&&(data.more||data.status==='retry'||data.status==='conflict'))timer=setTimeout(refresh,3000)
      }catch{
        if(!stopped)set({status:'unavailable'})
      }finally{
        running=false
        if(queued&&!stopped){
          queued=false
          clearTimeout(timer)
          timer=setTimeout(refresh,300)
        }
      }
    }
    run.current=refresh
    const resume=()=>{if(!document.hidden&&Date.now()-last>2500)refresh()}
    const interval=setInterval(()=>{if(!document.hidden)refresh()},60000)
    window.addEventListener('online',resume)
    window.addEventListener('focus',resume)
    document.addEventListener('visibilitychange',resume)
    refresh()
    return ()=>{
      stopped=true
      run.current=null
      clearInterval(interval)
      clearTimeout(timer)
      window.removeEventListener('online',resume)
      window.removeEventListener('focus',resume)
      document.removeEventListener('visibilitychange',resume)
    }
  },[enabled,account,call])
  return {enabled,enable,result,refresh:choice=>run.current?.(choice)}
}
