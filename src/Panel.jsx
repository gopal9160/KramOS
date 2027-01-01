import {Card,Button,Chip,motion,gentleSpring} from './ui'
import {useReducedMotion} from 'framer-motion'
import React, { useState } from 'react'
import { ArrowUpDown, Search, Maximize2, Minimize2, Plus, SlidersHorizontal } from 'lucide-react'

export default function Panel({title, icon: Icon, tabs=[], tab, change, add, addLabel, children, action, tools=true}) {
  const reduce = useReducedMotion()
  const [query, search] = useState('')
  const [reverse, sort] = useState(false)
  const [finding, find] = useState(false)
  const [full, expand] = useState(false)
  const [compact, dense] = useState(false)
  const filter = rows => {
    const term=query.trim().toLowerCase()
    const matches = rows.filter(r => !term||[r.title,r.name,r.body].join(' ').toLowerCase().includes(term))
    return reverse ? matches.reverse() : matches
  }
  const pillId='tab-pill-'+title.toLowerCase().replace(/\s+/g,'-')
  return <Card as="section" id={title.toLowerCase()} className={(full?'full ':'')+(compact?'dense':'')}
    onKeyDown={e=>{if(e.key==='Escape') expand(false)}}>
    <h2><Icon/>{title}</h2>
    <div className="inside">
      {tools && <div className="toolbar">
        <div className="tabs">{tabs.map(([name,Symbol])=>{
          const active=tab===name
          return <Chip key={name} aria-pressed={active} onClick={()=>change?.(name)}>
            {active&&<motion.span className="tab-pill" aria-hidden="true"
              layoutId={reduce?undefined:pillId}
              transition={reduce?{duration:0}:gentleSpring}/>}
            {Symbol&&<Symbol/>}{name[0].toUpperCase()+name.slice(1)}
          </Chip>
        })}</div>
        {action}
        <div className="tools">
          {typeof children==='function' && <>
            <Button title="Search" onClick={()=>{find(!finding); search('')}}><Search/></Button>
            <Button title="Reverse order" aria-pressed={reverse} onClick={()=>sort(!reverse)}><ArrowUpDown/></Button>
          </>}
          <Button title={full?'Restore':'Expand'} onClick={()=>expand(!full)}>{full?<Minimize2/>:<Maximize2/>}</Button>
          <Button title="Compact spacing" aria-pressed={compact} onClick={()=>dense(!compact)}><SlidersHorizontal/></Button>
          {add && <Button className="new" onClick={()=>add()}><Plus/>{addLabel}</Button>}
        </div>
      </div>}
      {finding && <input autoFocus type="search" aria-label={'Search '+title} placeholder={'Search '+title.toLowerCase()} value={query} onChange={e=>search(e.target.value)}/>}
      {typeof children==='function'?children(filter):children}
    </div>
  </Card>
}

export function Add({onClick,children}) {
  return <Button className="add" onClick={onClick}><Plus/>{children}</Button>
}

export function Meter({rows, color}) {
  const percent = rows.length ? Math.round(rows.filter(r=>r.done).length*100/rows.length) : 0
  return <span className="meter" style={{'--color':color}}>{percent}%<progress max="100" value={percent}/></span>
}
