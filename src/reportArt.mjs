import {termName} from './goalProgress.mjs'
import {goalLabel} from './dailyReport.mjs'
import neon from './reportPhotos/tokyo.jpg'
import forest from './reportPhotos/forest.jpg'
import lake from './reportPhotos/dusk.jpg'
import hills from './reportPhotos/paper.jpg'

export const looks={
  neon:{name:'Neon',photo:neon,bg:'#101126',ink:'#f4f3ff',soft:'#bbbde0',pop:'#9dbdff'},
  forest:{name:'Forest',photo:forest,bg:'#081a1a',ink:'#f2fff6',soft:'#a3c3be',pop:'#82e3bb'},
  dusk:{name:'Lake',photo:lake,bg:'#121d24',ink:'#f7fbff',soft:'#b2cdd4',pop:'#ffbc89'},
  paper:{name:'Paper',photo:hills,bg:'#fff6e4',ink:'#281f17',soft:'#70533f',pop:'#ae4108'}
}
const WIDTH=1200,HEIGHT=1350

// The visible canvas is also the exported PNG, including font metrics and line breaks.
export function drawReport(canvas,report,page,image,position=50){
  const {metrics,style,pages,day,date,weekday}=report
  const ctx=canvas.getContext('2d')
  const {bg,ink,soft,pop}=looks[style.theme]
  const accent=style.accent||pop
  const rows=pages[page]
  const sections=['target','goal','task'].map(kind=>rows.filter(t=>t.kind===kind)).filter(a=>a.length)
  const grid=report.grid
  const columns=grid&&rows.length?Math.max(12,Math.ceil(Math.sqrt(grid.length*5))):grid?.length>200?37:grid?.length>60?20:10
  const stepSize=Math.min(Math.floor(1080/columns),grid&&rows.length?Math.floor(200/Math.ceil(grid.length/columns)):108)
  const gridHeight=grid?94+Math.ceil(grid.length/columns)*stepSize:0
  const height=HEIGHT-106-183-sections.length*64-rows.length*90-gridHeight
  canvas.width=WIDTH
  canvas.height=HEIGHT
  const text=(content,x,y,size,weight,color,align='left',font='"Inter Variable",sans-serif',width=1090)=>{
    ctx.fillStyle=color
    ctx.textAlign=align
    ctx.font=weight+' '+size+'px '+font
    let s=String(content).replace(/\s+/g,' ').trim()
    if(ctx.measureText(s).width>width){
      const chars=Array.from(s)
      let low=0,high=chars.length
      while(low<high){
        const mid=Math.ceil((low+high)/2)
        if(ctx.measureText(chars.slice(0,mid).join('')+'…').width>width)high=mid-1
        else low=mid
      }
      s=chars.slice(0,low).join('')+'…'
    }
    ctx.fillText(s,x,y)
  }
  const line=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
  function tick(x,y){
    ctx.fillStyle=accent
    ctx.beginPath();ctx.arc(x,y,17,0,2*Math.PI);ctx.fill()
    ctx.strokeStyle=bg;ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round'
    ctx.beginPath();ctx.moveTo(x-8,y);ctx.lineTo(x-2,y+6);ctx.lineTo(x+9,y-6);ctx.stroke()
  }

  line(0,0,WIDTH,HEIGHT,bg)
  const light=style.theme==='paper'
  const bottom=height+18
  if(image){
    const w=image.naturalWidth,h=image.naturalHeight
    const zoom=Math.max(WIDTH/w,bottom/h)
    const sw=WIDTH/zoom,sh=bottom/zoom
    ctx.drawImage(image,(w-sw)*position/100,(h-sh)*position/100,sw,sh,0,0,WIDTH,bottom)
  }
  const shade=ctx.createLinearGradient(0,0,0,bottom)
  shade.addColorStop(0,'#0c0917cc')
  shade.addColorStop(.34,'#0c091700')
  shade.addColorStop(.64,bg+'48')
  shade.addColorStop(.89,bg+'eb')
  shade.addColorStop(1,bg)
  line(0,0,WIDTH,bottom,shade)
  ctx.save()
  ctx.translate(0,height)
  ctx.scale(1,Math.min(height*.88,550)/930)
  const side=ctx.createRadialGradient(0,0,0,0,0,930)
  side.addColorStop(0,bg+'eb');side.addColorStop(.45,bg+'a8');side.addColorStop(1,bg+'00')
  line(0,-930,WIDTH,930,side)
  ctx.restore()
  ctx.fillStyle='#fff'
  ctx.fill(new Path2D('M88 42 L59 78 H79 L72 101 L105 65 H84 Z'))
  text('KramOS',118,85,39,720,'#fff')
  text(date.toUpperCase(),WIDTH-62,83,30,620,'#fff','right')
  const title=style.heading.trim()||'Daily progress'
  ctx.save()
  ctx.shadowColor=light?'#fff6e455':'#12061366';ctx.shadowBlur=22
  if(day){
    text(day.toUpperCase(),65,height-129,35,720,ink)
    line(62,height-105,67,5,accent)
  }
  text(title,55,height-13,title.length>24?65:title.length>17?79:104,light?500:690,ink,'left',light?'Georgia,serif':'"Inter Variable",sans-serif',1090)
  ctx.restore()

  ctx.save()
  const step=1080/metrics.length
  metrics.forEach(([name,n],i)=>{
    const x=62+i*step
    if(i)line(x-24,height+42,2,100,ink+'31')
    text(n,x,height+98,String(n).length>5?51:63,660,ink,'left','"Inter Variable",sans-serif',step-34)
    text(name,x,height+142,29,490,soft)
  })
  let y=height+183
  if(grid){
    line(62,y,1076,2,ink+'33')
    text('CHECK-INS',62,y+52,29,690,soft)
    text(Math.round(100*grid.filter(s=>s==='done').length/grid.length)+'% complete',1138,y+52,29,620,accent,'right')
    grid.forEach((state,i)=>{
      const size=stepSize-Math.ceil(stepSize*.16)
      const x=62+i%columns*((1076-size)/Math.max(1,columns-1))
      const top=y+78+Math.floor(i/columns)*stepSize
      ctx.fillStyle=state==='done'?accent:state==='open'?ink+'50':ink+'16'
      ctx.beginPath()
      ctx.roundRect(x,top,size,size,size*.18)
      ctx.fill()
    })
    y+=gridHeight
  }
  for(const group of sections){
    const goal=group[0].kind==='goal'
    const target=group[0].kind==='target'
    line(62,y,1076,2,ink+'33')
    text(target?'TARGETS':goal?'GOALS':'COMPLETED TASKS',62,y+53,29,690,soft)
    if(target)text('DAY   /   TOTAL',1138,y+53,26,600,soft,'right')
    y+=64
    for(const row of group){
      if(target){
        text(row.title,62,y+48,34,590,ink,'left','"Inter Variable",sans-serif',515)
        text('+'+row.amount+'    ·    '+row.total+' / '+row.goal+'    ·    '+row.percent+'%',1138,y+48,30,620,accent,'right','"Inter Variable",sans-serif',548)
        line(62,y+67,1076,6,ink+'28')
        line(62,y+67,1076*row.percent/100,6,accent)
      }else if(goal){
        text(termName(row.term),62,y+56,29,540,soft)
        text(row.title,256,y+56,35,590,ink,'left','"Inter Variable",sans-serif',655)
        if(!row.achieved){
          line(257,y+74,585,5,ink+'23')
          line(257,y+74,585*row.percent/100,5,accent)
        }
        text(goalLabel(row),1138,y+56,32,620,accent,'right')
      }else{
        tick(81,y+44)
        text(row.title,124,y+56,37,520,ink,'left','"Inter Variable",sans-serif',1007)
      }
      y+=90
    }
  }
  ctx.restore()
  line(62,HEIGHT-98,WIDTH-124,2,ink+'33')
  text(style.signature.trim()||weekday,62,HEIGHT-40,32,600,ink,'left','"Inter Variable",sans-serif',810)
  if(pages.length>1)text((page+1)+' / '+pages.length,WIDTH-62,HEIGHT-40,30,570,soft,'right')
  else {
    for(let i=0;i<9;i++)line(WIDTH-226+i*19,HEIGHT-49-8*Math.sin(i*.83),11,9+8*Math.sin(i*.83),accent)
  }
}
