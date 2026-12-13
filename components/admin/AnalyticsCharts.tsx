import { useEffect, useId, useRef, useState } from 'react'
import type { Breakdown, Usage } from '@/lib/analytics/usage'

export function TrendChart({ daily, metric }: { daily: Usage['daily']; metric: 'views'|'sessions'|'actions' }) {
  const container=useRef<HTMLDivElement>(null), [width,setWidth]=useState(800)
  useEffect(()=>{
    if(!container.current)return
    const observer=new ResizeObserver(entries=>setWidth(Math.max(240,entries[0].contentRect.width)))
    observer.observe(container.current)
    return()=>observer.disconnect()
  },[])
  const right=width-16
  const gradient=useId(), max=Math.max(4,Math.ceil(Math.max(0,...daily.map(day=>day[metric]))/4)*4)
  const x=(index:number)=>48+index*(right-48)/Math.max(1,daily.length-1)
  const y=(value:number)=>208-value*176/max
  const path=daily.map((day,index)=>`${index?'L':'M'}${x(index)},${y(day[metric])}`).join(' ')
  return <div className="sy-analytics-trend" ref={container}>
    <svg viewBox={`0 0 ${width} 250`} role="img" aria-label={`Daily ${metric}, ${daily[0]?.date} through ${daily.at(-1)?.date}. Data table follows.`}>
      <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--sy-accent)" stopOpacity=".14"/><stop offset="100%" stopColor="var(--sy-accent)" stopOpacity="0"/></linearGradient></defs>
      {[0,.25,.5,.75,1].map(t=><g key={t}><line x1="48" x2={right} y1={y(t*max)} y2={y(t*max)} stroke="var(--sy-line)"/><text x="36" y={y(t*max)+4} textAnchor="end">{Math.round(t*max).toLocaleString()}</text></g>)}
      {daily.length>0&&<><path d={`${path} L${x(daily.length-1)},208 L48,208 Z`} fill={`url(#${gradient})`}/><path d={path} fill="none" stroke="var(--sy-accent)" strokeWidth="2.5" strokeLinejoin="round"/>
      {daily.map((day,index)=><circle key={day.date} cx={x(index)} cy={y(day[metric])} r="3.5" fill="var(--sy-surface)" stroke="var(--sy-accent)" tabIndex={0} aria-label={`${day.date}: ${day[metric]} ${metric}`}><title>{day.date}: {day[metric]} {metric}</title></circle>)}
      <text x="48" y="240">{daily[0].date}</text><text x={right} y="240" textAnchor="end">{daily.at(-1)?.date}</text></>}
    </svg>
    <details className="sy-chart-data"><summary>View daily data</summary><div className="sy-admin-table-scroll"><table><caption>UTC daily observations</caption><thead><tr><th>Date</th><th>Page views</th><th>Browser sessions</th><th>Feature events</th></tr></thead><tbody>{daily.map(day=><tr key={day.date}><td>{day.date}</td><td>{day.views}</td><td>{day.sessions}</td><td>{day.actions}</td></tr>)}</tbody></table></div></details>
  </div>
}
export function BreakdownChart({ rows, label=(key)=>key, empty='No observations recorded.', limit=8 }: { rows:Breakdown; label?:(key:string)=>string; empty?:string; limit?:number }) {
  const max=Math.max(1,...rows.map(row=>row.count)), total=rows.reduce((sum,row)=>sum+row.count,0)
  return rows.length?<><ol className="sy-analytics-bars">{rows.slice(0,limit).map(row=><li key={row.key}>
    <div><span title={label(row.key)}>{label(row.key)}</span><strong>{row.count.toLocaleString()} <small>{Math.round(row.count/total*100)}%</small></strong></div>
    <div className="sy-analytics-track" aria-hidden="true"><span style={{width:`${row.count/max*100}%`}}/></div>
  </li>)}</ol>{rows.length>limit&&<details className="sy-chart-data"><summary>Show all {rows.length} categories</summary><ul className="sy-analytics-complete">{rows.map(row=><li key={row.key}><span>{label(row.key)}</span><strong>{row.count.toLocaleString()}</strong></li>)}</ul></details>}</>:<p className="sy-analytics-empty">{empty}</p>
}
export function ActivityHeatmap({ hours }: { hours:number[][] }) {
  const max=Math.max(1,...hours.flat()),days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
  return <div className="sy-heatmap-scroll"><div className="sy-heatmap" role="group" aria-label="Recorded activity by weekday and hour in UTC. Each cell contains its count on focus or hover.">
    <span/>{Array.from({length:24},(_,hour)=><span key={hour} className="sy-heatmap-hour">{hour%6===0?`${hour}:00`:''}</span>)}
    {hours.map((row,day)=><div className="sy-heatmap-row" key={day}><span>{days[day]}</span>{row.map((count,hour)=><span className="sy-heatmap-cell" key={hour} tabIndex={0} aria-label={`${days[day]} ${hour}:00 UTC: ${count} events`} title={`${days[day]} ${hour}:00 UTC: ${count} events`} style={{background:`color-mix(in srgb, var(--sy-text) ${count?15+count/max*70:4}%, var(--sy-surface))`}} />)}</div>)}
  </div><p className="sy-caption">UTC time. Stronger shading represents more recorded events.</p></div>
}
