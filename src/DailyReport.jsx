import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Copy,Download,RotateCcw,X,ArrowUpRight,Check,Image as ImageIcon} from 'lucide-react'
import {Button,Chip} from './ui'
import {read} from './data'
import {dailyProgress,draftCaption,captionSize,prepareReport,goalLabel,reportPages,targetLine} from './dailyReport.mjs'
import {termName} from './goalProgress.mjs'
import {drawReport,looks} from './reportArt.mjs'
import {plusDays} from './repeat.mjs'
import {localPhoto,preparePhoto} from './reportPhoto.mjs'
import {challengeStats,targetStats,targetKey} from './challenges.mjs'
import './dailyReport.css'

const defaults={theme:'neon',heading:'Daily progress',signature:'',start:'',titles:true,focus:true,habits:true,accent:'',custom:false,position:50}
function previousStyle(key){
  try{
    const style={...defaults,...JSON.parse(localStorage.getItem(key))}
    if(style.theme==='anime')style.theme='neon'
    if(Object.hasOwn(looks,style.theme)&&Object.keys(defaults).every(k=>typeof defaults[k]===typeof style[k]))return style
  }catch{}
  return defaults
}
function imageFile(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error()),'image/png'))
}
export default function DailyReport({today,records,goals,projects,tasks,log,account,close,challenge,challenges,automatic}){
  const key='kramos.report.v1.'+(account||'guest')
  const first=challenge?.start||'1900-01-01'
  const end=challenge?plusDays(first,challenge.days-1):today
  const last=end<today?end:today
  const [date,pick]=useState(last)
  const [style,set]=useState(()=>challenge?{...previousStyle(key),heading:challenge.title.slice(0,26),start:first}:previousStyle(key))
  const [hidden,hide]=useState(()=>new Set())
  const [index,show]=useState(0)
  const [draft,type]=useState(null)
  const [status,notify]=useState('')
  const [loaded,load]=useState(null)
  const [zoom,setZoom]=useState(false)
  const [photo,setPhoto]=useState(null)
  const [busy,setBusy]=useState(true)
  const [warning,warn]=useState('')
  const picker=useRef(null)
  const canvas=useRef(null)
  const captionField=useRef(null)
  const day=new Date(date+'T12:00:00')
  const habits=read('habits.'+day.toDateString()).length
  const data=useMemo(()=>dailyProgress({date,today,records,goals,projects,tasks,log,habits}),
    [date,today,records,goals,projects,tasks,log,habits])
  const measures=useMemo(()=>(challenge?[challenge]:challenges).flatMap(c=>
    date<c.start||date>plusDays(c.start,c.days-1)?[]:(c.targets||[]).map(t=>({
      ...targetStats(t,date,automatic.get(targetKey(c,t))),challengeTitle:c.title,key:targetKey(c,t)
    }))),[challenge,challenges,date,automatic])
  const selected=t=>challenge?!hidden.has(t.key):hidden.has(t.key)
  const report=useMemo(()=>{
    const included=measures.filter(selected)
    const result=prepareReport(data,style,hidden,included)
    if(!challenge)return result
    const {day,count,current,best,checked}=challengeStats(challenge,date)
    const logged=new Set(challenge.checks)
    const grid=Array.from({length:challenge.days},(_,i)=>i>=day?'future':logged.has(plusDays(first,i))?'done':'open')
    return {...result,day:'Day '+day+' of '+challenge.days,rows:included,pages:reportPages(included,3),grid,
      metrics:[['Check-in',checked?'Done':date<today?'Missed':'Open'],['Days logged',count],['Streak',current],['Best streak',best]]}
  },[data,style,hidden,challenge,date,measures])
  const page=Math.min(index,report.pages.length-1)
  const auto=useMemo(()=>{
    if(!challenge)return draftCaption(report)
    const lines=[report.day+' · '+(style.heading.trim()||'Daily progress'),report.date,
      report.metrics.map(([name,value])=>name+' '+value).join(' · ')]
    const footer=style.signature.trim()?'\n'+style.signature.trim():''
    for(const row of report.rows){
      const line=targetLine(row)
      if(captionSize([...lines,line].join('\n')+footer)<=280)lines.push(line)
    }
    return lines.join('\n')+footer
  },[report,challenge,style])
  const caption=draft??auto
  const length=captionSize(caption)
  const rows=[...data.targets,...data.finished]
  const theme=looks[style.theme]
  const custom=style.custom&&!!photo
  const src=custom?photo:theme.photo
  const art=loaded?.src===src?loaded.image:null

  useEffect(()=>{
    let active=true
    localPhoto(key).then(value=>{if(active)setPhoto(value||null)})
      .catch(()=>{if(active)warn('Photo storage is unavailable in this browser.')})
      .finally(()=>{if(active)setBusy(false)})
    return ()=>{active=false}
  },[key])

  async function choosePhoto(file){
    if(busy)return
    setBusy(true);warn('')
    try{
      const next=file?await preparePhoto(file):null
      try{await localPhoto(key,next)}
      catch{
        if(!next)throw Error('Could not remove the saved photo. Please retry.')
        warn('Photo available for this report only. Browser storage is unavailable.')
      }
      setPhoto(next)
      change({custom:!!next,position:50})
    }catch(error){warn(error.message)}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    function paste(event){
      const file=event.clipboardData?.files[0]
      if(!file?.type.startsWith('image/'))return
      event.preventDefault()
      choosePhoto(file)
    }
    document.addEventListener('paste',paste)
    return ()=>document.removeEventListener('paste',paste)
  },[busy,key])

  useEffect(()=>{
    let disposed=false
    setZoom(false)
    const image=new Image()
    image.src=src
    Promise.all([image.decode().catch(()=>null),document.fonts.ready]).then(()=>{
      if(!disposed)load({src,image:image.naturalWidth?image:false})
    })
    return ()=>{disposed=true}
  },[src])
  useLayoutEffect(()=>{
    if(art!==null)drawReport(canvas.current,report,page,art,custom?style.position:50)
  },[report,page,art,custom])
  useEffect(()=>{
    if(!challenge)try{localStorage.setItem(key,JSON.stringify(style))}catch{}
  },[key,style,challenge])

  function change(fields){
    set(current=>({...current,...fields}))
    notify('')
    if('titles' in fields||'habits' in fields||'focus' in fields){type(null);show(0)}
  }
  function changeDay(value){
    if(!value||value>last||value<first||date===value)return
    pick(value);show(0);type(null);notify('')
  }
  function toggleRow(id){
    const next=new Set(hidden)
    if(hidden.has(id))next.delete(id)
    else next.add(id)
    hide(next);type(null);show(0);notify('')
  }
  async function download(){
    try{
      const blob=await imageFile(canvas.current)
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='KramOS-'+date+(report.pages.length>1?'-'+(page+1):'')+'.png'
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)
      notify('PNG ready. Attach it to your draft on X.')
    }catch{notify('Image export failed. Try copying the image.')}
  }
  async function copyImage(){
    try{
      await navigator.clipboard.write([new ClipboardItem({'image/png':imageFile(canvas.current)})])
      notify('Image copied. Paste it into your post on X.')
    }catch{notify('Image copy unavailable. Save the PNG instead.')}
  }
  async function copyText(){
    try{
      await navigator.clipboard.writeText(caption)
      notify('Caption copied.')
    }catch{
      captionField.current.select()
      notify('Caption selected. Use your device’s Copy command.')
    }
  }
  function flag(field,label){
    return <label className="report-option"><input type="checkbox" checked={style[field]} onChange={e=>change({[field]:e.target.checked})}/>{label}</label>
  }
  return <>
    <div className="report-head">
      <h3 id="report-title">Daily report</h3>
      <div className="report-day">
        <Button aria-label="Previous day" disabled={date===first} onClick={()=>changeDay(plusDays(date,-1))}><ChevronLeft/></Button>
        <input type="date" aria-label="Report date" min={first} max={last} value={date} onChange={e=>changeDay(e.target.value)}/>
        <Button aria-label="Next day" disabled={date>=last} onClick={()=>changeDay(plusDays(date,1))}><ChevronRight/></Button>
      </div>
      <Button onClick={close} aria-label="Close report"><X/></Button>
    </div>
    <div className="report-body">
      <div className="report-preview">
        <div className={'report-viewport'+(zoom?' enlarged':'')}>
          <button type="button" className="report-zoom" aria-label={zoom?'Fit entire report':'Zoom in on report'} aria-pressed={zoom}
            title={zoom?'Fit entire report':'Zoom in on report'} onClick={()=>setZoom(!zoom)}>
            <canvas ref={canvas} role="img" aria-label={report.date+' · '+report.metrics.map(([k,v])=>k+' '+v).join(', ')+' · '+report.pages[page].map(r=>r.kind==='target'?targetLine(r):r.title).join(', ')}/>
          </button>
        </div>
        {report.pages.length>1&&<div className="page-picker">
          <Button aria-label="Previous image" disabled={!page} onClick={()=>{show(page-1);notify('')}}><ChevronLeft/></Button>
          Image {page+1} of {report.pages.length}
          <Button aria-label="Next image" disabled={page+1===report.pages.length} onClick={()=>{show(page+1);notify('')}}><ChevronRight/></Button>
        </div>}
        <div className="image-actions">
          <Button className="mint" disabled={busy||art===null} onClick={download}><Download/>Save PNG{report.pages.length>1?' '+(page+1):''}</Button>
          {navigator.clipboard?.write&&window.ClipboardItem&&<Button className="outline" disabled={busy||art===null} onClick={copyImage}><ImageIcon/>Copy image</Button>}
        </div>
      </div>
      <div className="report-settings">
        <div className="report-label"><strong>Style</strong>
          <span className="tint-picker"><label>Accent<input type="color" aria-label="Accent color" value={style.accent||theme.pop} onChange={e=>change({accent:e.target.value})}/></label>
          {style.accent&&<Button title="Reset color" aria-label="Reset color" onClick={()=>change({accent:''})}><RotateCcw/></Button>}</span>
        </div>
        <div className="theme-list">
          {Object.entries(looks).map(([id,look])=><Chip key={id} aria-pressed={style.theme===id} onClick={()=>change({theme:id,accent:''})}>
            <span style={{backgroundImage:'url('+look.photo+')'}}>{style.theme===id&&<Check/>}</span>
            {look.name}
          </Chip>)}
        </div>
        <div className="report-photo" onDragOver={e=>e.preventDefault()} onDrop={e=>{
          e.preventDefault()
          if(e.dataTransfer.files.length)choosePhoto(e.dataTransfer.files[0])
          else warn('Save the photo or copy the image, then upload or paste it here.')
        }}>
          <input hidden ref={picker} type="file" aria-label="Cover photo" accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)choosePhoto(file)}}/>
          <div className="photo-actions">
            <Button className="outline" disabled={busy} onClick={()=>picker.current.click()}><ImageIcon/>{photo?'Replace photo':'Upload photo'}</Button>
            {photo&&<Button disabled={busy} onClick={()=>choosePhoto(null)}>Remove photo</Button>}
            <a href="https://www.pinterest.com/search/pins/?q=cinematic%20landscape%20photography" target="_blank" rel="noopener noreferrer">Find on Pinterest <ArrowUpRight/></a>
          </div>
          {photo&&<div className="photo-position">
            {flag('custom','Use my photo')}
            {custom&&<label>Position<input aria-label="Photo position" type="range" min="0" max="100" value={style.position} onChange={e=>change({position:Number(e.target.value)})}/></label>}
          </div>}
          <p role="status">{warning||(art===false?'Could not load this cover. Try another photo.':photo?'Saved in this browser only. Choose a style to change the colours.':'Drop or paste a photo here. Use a photo you own or have permission to share.')}</p>
        </div>
        <div className="report-fields">
          <label>Heading<input aria-label="Report heading" value={style.heading} maxLength="26" placeholder="Daily progress" onChange={e=>change({heading:e.target.value})}/></label>
          <label>Signature<input aria-label="Signature" autoComplete="off" placeholder="@yourhandle" value={style.signature} maxLength="24" onChange={e=>change({signature:e.target.value})}/></label>
        </div>
        {challenge?<p className="report-empty">{report.day} · Only this challenge is included.</p>:<>
        <div className="report-options">
          <label className="report-option"><input type="checkbox" checked={!!style.start} onChange={e=>change({start:e.target.checked?date:''})}/>Day number</label>
          {style.start&&<label className="series-date">Day 1<input type="date" aria-label="Day 1 date" min="1900-01-01" max={today} value={style.start} onChange={e=>{if(e.target.validity.valid)change({start:e.target.value})}}/></label>}
        </div>
        <div className="report-options">
          {flag('titles','Titles')}{flag('focus','Focus')}{flag('habits','Habits')}
        </div>
        {rows.length?<details className="pick-rows">
          <summary>Choose tasks and goals <span>{rows.filter(r=>!hidden.has(r.key)).length} of {rows.length}</span></summary>
          {rows.map(r=><label className="report-option" key={r.key}>
            <input checked={!hidden.has(r.key)} type="checkbox" onChange={()=>toggleRow(r.key)}/>
            <span>{r.title}{r.kind==='goal'&&<small>{termName(r.term)} · {goalLabel(r)}</small>}</span>
          </label>)}
        </details>:<p className="report-empty">No completed tasks or goals to show for this day.</p>}
        </>}
        {measures.length>0&&(challenge||style.titles)&&<details className="pick-rows">
          <summary>Challenge targets <span>{measures.filter(selected).length} of {measures.length}</span></summary>
          {measures.map(t=><label className="report-option" key={t.key}>
            <input type="checkbox" checked={selected(t)} onChange={()=>toggleRow(t.key)}/>
            <span>{targetLine(t)}{!challenge&&<small>{t.challengeTitle}</small>}</span>
          </label>)}
        </details>}
        <div className="report-label caption-label">
          <label htmlFor="report-caption">X caption</label>
          {draft!==null&&<Button onClick={()=>{type(null);notify('')}}><RotateCcw/>Regenerate</Button>}
          <span className={length>280?'too-long':''}>{length} / 280</span>
        </div>
        <textarea id="report-caption" ref={captionField} rows="5" value={caption} onChange={e=>{type(e.target.value);notify('')}}/>
        <div className="caption-actions">
          <Button className="outline" onClick={copyText} disabled={!caption.trim()}><Copy/>Copy caption</Button>
          <Button className="mint" disabled={!caption.trim()||length>280} onClick={()=>window.open('https://x.com/intent/tweet?text='+encodeURIComponent(caption),'_blank','noopener,noreferrer')}>Draft on X <ArrowUpRight/></Button>
        </div>
        <p role="status" className="report-feedback">{length>280?'Shorten your caption before opening X.':status||'Save or copy the image, then attach it in X. Only the caption opens in the draft.'}</p>
      </div>
    </div>
  </>
}
