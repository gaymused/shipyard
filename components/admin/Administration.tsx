'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowUpRight, BarChart3, Download, Globe2, RefreshCw, Settings2 } from 'lucide-react'
import BrandMark from '@/components/brand/BrandMark'
import AppearanceControl from '@/components/ui/AppearanceControl'
import { Notice, Skeleton } from '@/components/ui/Foundation'
import { FEATURE_LABELS, type Usage } from '@/lib/analytics/usage'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { ActivityHeatmap, BreakdownChart, TrendChart } from './AnalyticsCharts'
import RecordMaintenance from './RecordMaintenance'

const sections=[{id:'overview',label:'Overview',icon:BarChart3},{id:'usage',label:'Product usage',icon:Activity},{id:'audience',label:'Audience',icon:Globe2},{id:'operations',label:'Operations',icon:Settings2}] as const
type Section=(typeof sections)[number]['id']
type Dataset={configured:boolean;usage:Usage|null;truncated?:boolean;generatedAt?:string}
const pageNames:Record<string,string>={'/':'Landing page','/dashboard':'Overview','/registry':'Discover','/deploy':'Deploy','/templates':'Templates','/interact/:address':'Contract interactions','/workspaces':'Workspaces','/workspaces/:id':'Workspace detail','/saved':'Saved applications','/history':'Transactions','/settings':'Settings','/help':'Help','/status':'Environment status','/builders':'Builders','/compare':'Compare','/handoff':'Agent handoff','/skills':'Agent integration','/other':'Other pages'}
const friendly=(name:string)=>FEATURE_LABELS[name]||name.replaceAll('_',' ')
const countryName=(code:string)=>{if(code==='unknown')return 'Unknown / not recorded';try{return new Intl.DisplayNames(['en'],{type:'region'}).of(code)||code}catch{return code}}
const dimensionName=(value:string)=>value==='unknown'?'Unknown / not recorded':value==='direct'?'Direct / no referrer':value[0].toUpperCase()+value.slice(1)
function Panel({title,note,children,id}: {title:string;note?:string;children:React.ReactNode;id?:string}) {
  return <section className="sy-analytics-panel" id={id}><header><h2>{title}</h2>{note&&<p>{note}</p>}</header>{children}</section>
}
export default function Administration() {
  const [section,setSection]=useState<Section>('overview'),[days,setDays]=useState('30'),[metric,setMetric]=useState<'views'|'sessions'|'actions'>('views')
  const [data,setData]=useState<Dataset|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[live,setLive]=useState(false)
  const request=useRef<AbortController|null>(null)
  const load=useCallback(async()=>{
    request.current?.abort();const controller=new AbortController();request.current=controller;setBusy(true);setError(null)
    try {
      const response=await fetch(`/api/admin/usage?days=${days}`,{cache:'no-store',signal:controller.signal})
      const payload=await response.json()
      if(!response.ok)throw new Error(payload.error||'Analytics could not be loaded.')
      if(!controller.signal.aborted)setData(payload)
    } catch(cause) {if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Analytics could not be loaded.')}
    finally {if(!controller.signal.aborted)setBusy(false)}
  },[days])
  useEffect(()=>{void load();return()=>request.current?.abort()},[load])
  useEffect(()=>{if(!live)return;const timer=setInterval(()=>void load(),60000);return()=>clearInterval(timer)},[live,load])
  const usage=data?.usage
  const exportDaily=()=>{
    if(!usage)return
    const csv=['UTC date,Page views,Browser sessions,Feature events',...usage.daily.map(day=>`${day.date},${day.views},${day.sessions},${day.actions}`)].join('\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),anchor=document.createElement('a');anchor.href=url;anchor.download=`shipyard-analytics-${usage.range.start}-${usage.range.end}.csv`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  const totals=usage?.summary
  return <div className="sy-admin-workspace">
    <a href="#admin-main" className="sy-skip">Skip to analytics</a>
    <header className="sy-admin-header"><Link className="sy-brand" href="/" aria-label="Shipyard home"><BrandMark className="sy-brand-mark"/><span>Shipyard</span></Link><span className="sy-admin-label">Analytics</span><div><AppearanceControl/><Link href="/dashboard" className="sy-admin-return">Open app <ArrowUpRight size={15} aria-hidden="true"/></Link></div></header>
    <div className="sy-admin-layout"><aside className="sy-admin-sidebar"><p>ADMINISTRATION</p><nav aria-label="Analytics navigation">{sections.map(item=><button type="button" key={item.id} aria-pressed={section===item.id} onClick={()=>setSection(item.id)}><item.icon size={17} aria-hidden="true"/>{item.label}</button>)}</nav><div className="sy-admin-sidebar-foot"><span className="sy-admin-status-dot"/>First-party analytics<p>Public aggregate reporting</p><Link href="/privacy">Data and privacy</Link></div></aside>
    <main id="admin-main" className="sy-analytics-main" tabIndex={-1}>
      <div className="sy-analytics-heading"><div><p className="sy-eyebrow">SHIPYARD / ANALYTICS</p><h1>{sections.find(item=>item.id===section)?.label}</h1><p>Understand how Shipyard is used.</p></div><div className="sy-analytics-toolbar"><label className="sr-only" htmlFor="analytics-range">Date range</label><select id="analytics-range" value={days} onChange={event=>{setData(null);setDays(event.target.value)}}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="60">Last 60 days</option></select><button type="button" onClick={()=>void load()} disabled={busy} aria-label="Refresh analytics"><RefreshCw size={16} aria-hidden="true"/></button><button type="button" onClick={exportDaily} disabled={!usage} aria-label="Export daily analytics"><Download size={16} aria-hidden="true"/></button></div></div>
      <div className="sy-analytics-freshness"><span>{data?.generatedAt?`Updated ${new Date(data.generatedAt).toLocaleTimeString()}`:'Waiting for recorded data'}</span><label><input type="checkbox" checked={live} onChange={event=>setLive(event.target.checked)}/>Auto-refresh</label></div>
      {error&&<Notice title={data?'Refresh failed. Showing the last loaded data.':'Analytics unavailable'} error>{error}</Notice>}
      {data?.configured===false&&<Notice title="Analytics storage is not configured">Connect the server database to display recorded activity.</Notice>}
      {data?.truncated&&<Notice title="Partial coverage">The selected range exceeds 50,000 events. These totals cover the first 50,000 records only. Choose a shorter range.</Notice>}
      {busy&&!data&&<Skeleton label="Loading analytics"/>}
      {usage&&<>
        {!usage.summary.events&&<Notice title="No recorded activity in this range">Try a wider date range. The charts will populate from recorded page views and feature events.</Notice>}
        <div className="sy-analytics-kpis">{[{key:'views',label:'Page views',value:totals?.views,note:'Recorded page loads'},{key:'sessions',label:'Browser sessions',value:usage.coverage.withSession?totals?.sessions:null,note:'Tracked tabs, not unique people'},{key:'actions',label:'Feature events',value:totals?.actions,note:'Recorded product interactions'},{key:'failures',label:'Reported failures',value:totals?.failures,note:'Client-reported failed actions'}].map(item=><div key={item.key}><span>{item.label}</span><strong>{item.value==null?'Unavailable':item.value.toLocaleString()}</strong><small>{item.note}</small></div>)}</div>
        {section==='overview'&&<>
          <Panel title="Activity over time" note={`${usage.range.start} to ${usage.range.end} · UTC`}><div className="sy-chart-tabs" role="group" aria-label="Chart metric">{(['views','sessions','actions'] as const).map(value=><button type="button" key={value} aria-pressed={metric===value} onClick={()=>setMetric(value)}>{value==='views'?'Page views':value==='sessions'?'Sessions':'Feature events'}</button>)}</div><TrendChart daily={usage.daily} metric={metric}/></Panel>
          <div className="sy-analytics-grid"><Panel title="Most visited pages" note="Where recorded page views occur."><BreakdownChart rows={usage.pages} label={key=>pageNames[key]||key}/></Panel><Panel title="Product activity" note="Feature events, excluding page views."><BreakdownChart rows={usage.features} label={friendly}/></Panel></div>
          <Panel title="When Shipyard is used" note="Recorded events by weekday and hour."><ActivityHeatmap hours={usage.hours}/></Panel>
        </>}
        {section==='usage'&&<>
          <div className="sy-analytics-grid"><Panel title="Feature usage" note="Independent event counts, not a conversion funnel."><BreakdownChart rows={usage.features} label={friendly} limit={12}/></Panel><Panel title="Deployment outcomes" note="Reported stages can occur in different sessions or date ranges. Counts are not verified chain totals."><BreakdownChart rows={usage.workflow.filter(row=>row.count>0)}/></Panel><Panel title="Environments" note="Feature events carrying an environment."><BreakdownChart rows={usage.networks} label={key=>isNetworkId(key)?NETWORKS[key].name:key}/></Panel><Panel title="Templates" note="Events with a recorded template identifier."><BreakdownChart rows={usage.templates}/></Panel></div>
          <Panel title="Pages and workflows" note="Normalized routes exclude addresses, workspace IDs, and query strings."><BreakdownChart rows={usage.pages} label={key=>pageNames[key]||key} limit={16}/></Panel>
        </>}
        {section==='audience'&&<>
          <div className="sy-analytics-grid"><Panel title="Countries" note={`Country available for ${usage.coverage.withCountry.toLocaleString()} of ${usage.summary.views.toLocaleString()} page views. Network location may differ from physical location.`}><BreakdownChart rows={usage.countries} label={countryName}/></Panel><Panel title="Devices" note="Coarse device categories from request headers."><BreakdownChart rows={usage.devices} label={dimensionName}/></Panel><Panel title="Browsers" note="Browser families, without storing raw user agents."><BreakdownChart rows={usage.browsers} label={dimensionName}/></Panel><Panel title="Referring sites" note="Referring hosts on entry page views. Internal navigation is excluded; unavailable referrers are not inferred."><BreakdownChart rows={usage.referrers} label={key=>key==='direct'||key==='unknown'?dimensionName(key):key}/></Panel></div>
          <p className="sy-analytics-note">Country, device, browser, and referral collection starts with this release. Earlier events remain unknown. No precise locations or raw IP addresses are stored in analytics.</p>
        </>}
        {section==='operations'&&<>
          <Panel title="Recent observations" note="Latest 20 events within the selected range. These events do not establish execution evidence."><div className="sy-admin-table-scroll"><table><caption className="sr-only">Recent recorded events</caption><thead><tr><th>Time</th><th>Event</th><th>Context</th></tr></thead><tbody>{usage.recent.map((event,index)=><tr key={`${event.date}-${index}`}><td>{new Date(event.date).toLocaleString()}</td><td>{event.name==='page_viewed'?'Page viewed':friendly(event.name)}</td><td>{event.path?pageNames[event.path]||event.path:event.network&&isNetworkId(event.network)?NETWORKS[event.network].name:'Not recorded'}</td></tr>)}</tbody></table>{!usage.recent.length&&<p className="sy-analytics-empty">No recent observations.</p>}</div></Panel>
          <RecordMaintenance/>
        </>}
        <footer className="sy-analytics-footnote"><p>Browser sessions and client events are observations, not unique people or verified chain activity. Missing or blocked tracking is not included.</p><p>Last event: {usage.lastEventAt?new Date(usage.lastEventAt).toLocaleString():'None in this range'}. <Link href="/privacy">How data is handled</Link></p></footer>
      </>}
      {section==='operations'&&!usage&&<RecordMaintenance/>}
    </main></div>
  </div>
}
