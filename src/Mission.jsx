import {Button} from './ui'
import React,{useState} from 'react'
import {Flag,Lock,Plus,CheckCheck,X} from 'lucide-react'
import {Priority} from './Calendar'
import {stageOf,stages,blockers} from './mission.mjs'
import './mission.css'

export function Checklist({label,items=[],onChange}){
  function update(id,change){
    onChange(items.map(i=>i.id===id?{...i,...change}:i))
  }
  return <fieldset className="checklist">
    <legend>{label}s · {items.filter(i=>i.done).length}/{items.length}</legend>
    {items.map(i=><div key={i.id}>
      <input type="checkbox" aria-label={'Complete '+i.title} checked={i.done} onChange={()=>update(i.id,{done:!i.done})}/>
      <input aria-label={label} value={i.title} required pattern=".*\S.*" placeholder={label}
        onChange={e=>update(i.id,{title:e.target.value})}/>
      <Button type="button" aria-label={'Remove '+i.title} onClick={()=>onChange(items.filter(row=>row.id!==i.id))}><X/></Button>
    </div>)}
    <Button type="button" onClick={()=>onChange([...items,{id:crypto.randomUUID(),title:'',done:false}])}><Plus/>Add {label.toLowerCase()}</Button>
  </fieldset>
}

export function TaskFields({item,tasks,items,onChange}){
  const options=tasks.filter(t=>t.id!==item.id)
  return <>
    <label>Status<select name="stage" defaultValue={stageOf(item)}>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
    <Checklist label="Subtask" items={items} onChange={onChange}/>
    {options.length>0&&<details className="dependencies" open={!!item.dependsOn?.length}>
      <summary>Depends on</summary>
      {options.map(t=><label key={t.id}><input type="checkbox" name="dependsOn" value={t.id}
        defaultChecked={item.dependsOn?.includes(t.id)}/> {t.title} {t.done?' · Done':''}</label>)}
    </details>}
  </>
}

export function Milestones({project,save}){
  return <>
    {project.goal&&<span className="goal"><Flag/>{project.goal}</span>}
    {project.milestones?.map(m=><label key={m.id} className="milestone">
      <input type="checkbox" checked={m.done} onChange={()=>save({...project,milestones:project.milestones.map(i=>i.id===m.id?{...i,done:!i.done}:i)})}/>
      {m.title}
    </label>)}
  </>
}

export function Board({rows,tasks,projects,edit,move,add}){
  const [over,hover]=useState('')
  return <div className="kanban">
    {stages.map(stage=>{
      const cards=rows.filter(t=>stageOf(t)===stage)
      return <div key={stage} className={'lane '+(over===stage?'over':'')} data-stage={stage}
        onDragOver={e=>{e.preventDefault();hover(stage)}}
        onDrop={e=>{
          e.preventDefault()
          hover('')
          const t=rows.find(r=>String(r.id)===e.dataTransfer.getData('text/plain'))
          if(t) move(t,stage)
        }}>
        <h3>{stage}<span>{cards.length}</span></h3>
        {cards.map(t=>{
          const blocked=blockers(t,tasks)
          return <article key={t.id} draggable onDragEnd={()=>hover('')}
            onDragStart={e=>e.dataTransfer.setData('text/plain',String(t.id))}>
            <button type="button" onClick={()=>edit('Task',t)}>{t.title}</button>
            <div className="meta"><Priority task={t}/>{projects.find(p=>p.id===t.project)?.name || 'No project'}</div>
            <div className="meta">{t.duration||30} min {t.deadline?' · Due '+t.deadline.replace('T',' '):t.date?' · '+t.date:''}</div>
            {!!t.subtasks?.length&&<div className="meta"><CheckCheck/>{t.subtasks.filter(s=>s.done).length}/{t.subtasks.length} subtasks</div>}
            {!!blocked.length&&<div className="meta waiting"><Lock/>Waiting for {blocked.map(b=>b.title).join(', ')}</div>}
            <select aria-label={'Status of '+t.title} value={stage} onChange={e=>move(t,e.target.value)}>
              {stages.map(s=><option key={s}>{s}</option>)}
            </select>
          </article>
        })}
        {stage==='To do'&&<Button className="add" onClick={add}><Plus/>Add task</Button>}
      </div>
    })}
  </div>
}
