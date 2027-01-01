import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {motion,useReducedMotion,usePresence,AnimatePresence} from 'framer-motion'
import {Search,ChevronRight,CheckCircle2,Zap,Ellipsis} from 'lucide-react'

export const spring={type:'spring',duration:0.26,bounce:0.08}
export const gentleSpring={type:'spring',stiffness:360,damping:32,mass:0.8}
export const smoothEase=[0.22,1,0.36,1]
const instant={duration:0}

export function useFeedback(scale=0.98){
  const reduce=useReducedMotion()
  const quiet=scale>.99
  return {
    ...(quiet?{tabIndex:-1}:{}),
    initial:reduce?false:{opacity:0,y:quiet?6:2},
    animate:{opacity:1,y:0},
    exit:{opacity:0,y:reduce?0:3},
    whileTap:reduce||quiet?undefined:{scale},
    transition:reduce?instant:spring
  }
}

export function Button({className='', ...props}){
  const feedback=useFeedback(.97)
  return <motion.button {...feedback} className={'ui-button '+className} {...props}/>
}
export function Chip({className='',...props}){
  return <Button type="button" className={'chip '+className} {...props}/>
}
export function Card({as='div',className='',delay=0,...props}){
  const reduce=useReducedMotion()
  const Tag=as==='section'?motion.section:as==='article'?motion.article:motion.div
  return <Tag
    tabIndex={-1}
    initial={reduce?false:{opacity:0,y:8}}
    animate={{opacity:1,y:0}}
    exit={{opacity:0,y:reduce?0:4}}
    transition={reduce?instant:{duration:0.22,delay:delay/3,ease:smoothEase}}
    className={className}
    {...props}
  />
}
export function RingMeter({value=0,max=1,size=42,stroke=3.5,color='var(--mint)',label}){
  const reduce=useReducedMotion()
  const pct=max>0?Math.min(1,Math.max(0,value/max)):0
  const radius=(size-stroke)/2
  const circumference=2*Math.PI*radius
  return <span className="ring-meter" style={{width:size,height:size}} aria-hidden="true">
    <svg viewBox={`0 0 ${size} ${size}`}>
      <circle className="ring-track" cx={size/2} cy={size/2} r={radius} strokeWidth={stroke}/>
      <motion.circle
        className="ring-fill"
        cx={size/2} cy={size/2} r={radius}
        strokeWidth={stroke}
        strokeDasharray={circumference}
        initial={reduce?false:{strokeDashoffset:circumference}}
        animate={{strokeDashoffset:circumference*(1-pct)}}
        transition={reduce?instant:{duration:0.28,ease:smoothEase}}
        style={{stroke:color}}
      />
    </svg>
    {label!=null&&<b>{label}</b>}
  </span>
}
// Finish transient surfaces on schedule even when input interrupts a spring.
function useSurface(scale){
  const [present,remove]=usePresence()
  const feedback=useFeedback(scale)
  useEffect(()=>{
    if(present)return
    const timer=setTimeout(remove,200)
    return ()=>clearTimeout(timer)
  },[present,remove])
  return {...feedback,animate:present?feedback.animate:feedback.exit,inert:!present}
}
export function Modal({close,className='',children,...props}){
  const ref=useRef(null)
  const reduce=useReducedMotion()
  const surface=useSurface(.999)
  useLayoutEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    dialog.querySelector('[data-writing],input[name=title],input[type=search]')?.focus()
    return ()=>dialog.close()
  },[])
  return <AnimatePresence><motion.dialog key="surface" {...surface}
    initial={reduce?false:{opacity:0,y:10,scale:0.985}}
    animate={surface.inert?{opacity:0,y:6,scale:0.99}:{opacity:1,y:0,scale:1}}
    transition={reduce?instant:{duration:0.22,ease:smoothEase}}
    {...props} ref={ref}
    onCancel={e=>{e.preventDefault();close()}} className={'ui-modal '+className}>
    {children}
  </motion.dialog></AnimatePresence>
}

export function Toast({notice,dismiss,edit}){
  const [paused,pause]=useState(false)
  const reduce=useReducedMotion()
  useEffect(()=>{
    if(paused)return
    const timer=setTimeout(dismiss,6500)
    return ()=>clearTimeout(timer)
  },[notice,paused,dismiss])
  return <AnimatePresence><motion.div key="notice" className="saved" role="status" {...useSurface(.995)}
    initial={reduce?false:{opacity:0,y:14,scale:0.97}}
    animate={{opacity:1,y:0,scale:1}}
    transition={reduce?instant:gentleSpring}
    onPointerEnter={()=>pause(true)} onPointerLeave={()=>pause(false)}
    onFocus={()=>pause(true)} onBlur={()=>pause(false)}>
    <CheckCircle2/>{notice.message}<span>{notice.task.title}</span>
    {edit&&<Button onClick={edit}>Edit</Button>}
    {notice.undo&&<Button onClick={()=>{notice.undo();dismiss()}}>Undo</Button>}
  </motion.div></AnimatePresence>
}

export function Sidebar({page,pages,profile,edit,session,account}){
  const reduce=useReducedMotion()
  const feedback=useFeedback(.985)
  const links=useRef(null)
  useLayoutEffect(()=>{
    const strip=links.current
    const current=strip.querySelector('[aria-current]')
    const reveal=()=>{
      if(!current||strip.scrollWidth<=strip.clientWidth)return
      strip.scrollLeft=current.offsetLeft-(strip.clientWidth-current.offsetWidth)/2
    }
    reveal()
    const observer=new ResizeObserver(reveal)
    observer.observe(strip)
    return ()=>observer.disconnect()
  },[page])
  return <motion.nav {...useFeedback(.999)} className="rail" aria-label="KramOS">
    <motion.a {...feedback} href="#today" className="wordmark" aria-label="KramOS">
      <span className="wordmark-mark" aria-hidden="true"><Zap/></span>KramOS
    </motion.a>
    <Button className="lookup" aria-label="Search" onClick={()=>edit('Search')}><Search/><span>Search</span><kbd>{navigator.platform.includes('Mac')?'⌘':'Ctrl'} K</kbd></Button>
    <div className="rail-links" ref={links}>{Object.entries(pages).map(([key,[name,Icon]])=>{
      const active=page===key
      return <motion.a {...feedback} key={key} href={'#'+key} aria-current={active?'page':undefined}>
        {active&&<motion.span className="rail-indicator" aria-hidden="true"
          layoutId={reduce?undefined:'rail-indicator'}
          transition={reduce?instant:gentleSpring}/>}
        <Icon/>{name}{key==='focus'&&session&&<small>{session.end?'Live':'Paused'}</small>}
      </motion.a>
    })}</div>
    <Button className="all-pages" aria-label="All pages" onClick={()=>edit('Menu')}><Ellipsis/>More</Button>
    {account}
    <Button className="identity" aria-label="Profile and backups" onClick={()=>edit('Profile',{title:profile})}>
      <b>{profile[0].toUpperCase()}</b><span>{profile}<small>Profile and backups</small></span><ChevronRight/>
    </Button>
  </motion.nav>
}

export {AnimatePresence,motion}
