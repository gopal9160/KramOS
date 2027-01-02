import React,{useEffect,useRef,useState} from 'react'
import {ImagePlus,Check,X,Upload,ArrowUpRight} from 'lucide-react'
import {Button,Card,Modal,AnimatePresence} from './ui'
import {localPhoto,preparePhoto} from './reportPhoto.mjs'
import lake from './reportPhotos/dusk.jpg'
import forest from './reportPhotos/forest.jpg'
import hills from './reportPhotos/paper.jpg'
import neon from './reportPhotos/tokyo.jpg'
import './todayBanner.css'

const photos={Lake:lake,Forest:forest,Hills:hills,Neon:neon}
const initial={name:'Lake',photo:null,position:50}

export default function TodayBanner({account,children}){
  const key='kramos.today.v1.'+account
  const [saved,setSaved]=useState(initial)
  const [draft,setDraft]=useState(null)
  const [busy,setBusy]=useState(true)
  const [error,warn]=useState('')
  const [ratio,resize]=useState(4)
  const image=useRef(null)
  const picker=useRef(null)
  const cover=draft||saved
  const src=cover.name==='Custom'?cover.photo:photos[cover.name]
  const position=cover.position+'% '+cover.position+'%'

  useEffect(()=>{
    let active=true
    localPhoto(key).then(data=>{
      if(active&&data&&(Object.hasOwn(photos,data.name)||data.name==='Custom'&&data.photo))setSaved(data)
    }).catch(()=>{}).finally(()=>{if(active)setBusy(false)})
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      if(width&&height)resize(width/height)
    })
    observer.observe(image.current)
    return ()=>{active=false;observer.disconnect()}
  },[key])

  async function upload(file){
    if(!file||busy)return
    warn('');setBusy(true)
    try{
      const photo=await preparePhoto(file)
      setDraft({name:'Custom',photo,position:50})
    }catch(e){warn(e.message)}
    finally{setBusy(false)}
  }
  async function save(){
    setBusy(true)
    try{
      await localPhoto(key,draft)
      setSaved(draft);setDraft(null)
    }catch{warn('Could not save this background. Check your browser storage and try again.')}
    finally{setBusy(false)}
  }
  function close(){if(!busy)setDraft(null)}
  return <>
    <Card className="spotlight" delay={0.03}>
      <img ref={image} className="today-landscape" alt="" src={src} style={{objectPosition:position}}/>
      {children}
      <Button className="cover-change" disabled={busy} aria-label="Change Today background" title="Change Today background"
        onClick={()=>{warn('');setDraft(saved)}}><ImagePlus/></Button>
    </Card>
    <AnimatePresence>{draft&&<Modal className="cover-editor" close={close} aria-labelledby="today-cover-heading"
      onPaste={e=>{if(e.clipboardData.files.length){e.preventDefault();upload(e.clipboardData.files[0])}}}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();upload(e.dataTransfer.files[0])}}>
      <Button className="close" aria-label="Cancel background changes" onClick={close}><X/></Button>
      <h3 id="today-cover-heading">Today background</h3>
      <div className="cover-sample" style={{aspectRatio:ratio}}>
        <img alt="Today background preview" src={src} style={{objectPosition:position}}/>
      </div>
      <label className="cover-position">Position<input type="range" min="0" max="100" value={draft.position}
        onChange={e=>setDraft({...draft,position:Number(e.target.value)})}/></label>
      <div className="cover-options">
        {Object.entries(draft.photo?{...photos,Custom:draft.photo}:photos).map(([name,url])=>
          <Button key={name} aria-pressed={name===draft.name} onClick={()=>setDraft({...draft,name,position:50})}>
            <img src={url} alt=""/>{name===draft.name&&<Check/>}{name}
          </Button>)}
      </div>
      <div className="cover-files">
        <input ref={picker} hidden type="file" aria-label="Today photo" accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={e=>{upload(e.target.files[0]);e.target.value=''}}/>
        <Button className="outline" onClick={()=>picker.current.click()} disabled={busy}><Upload/>{draft.photo?'Replace photo':'Upload photo'}</Button>
        {draft.photo&&<Button onClick={()=>setDraft(draft.name==='Custom'?initial:{...draft,photo:null})}>Remove photo</Button>}
        <a href="https://www.pinterest.com/search/pins/?q=landscape%20photography" target="_blank" rel="noopener noreferrer">Find on Pinterest <ArrowUpRight/></a>
      </div>
      <p role="status">{error||'Drop or paste a photo here. Your background stays in this browser.'}</p>
      <div className="editor-actions">
        <Button onClick={close}>Cancel</Button>
        <Button className="mint" disabled={busy} onClick={save}>Save background</Button>
      </div>
    </Modal>}</AnimatePresence>
  </>
}
