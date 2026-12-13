import { recentUtcRange, type AdminAnalyticsEvent } from './adminMetrics'
import { safeAnalyticsPath, safeReferrer } from './event-policy'

export type UsageEvent = AdminAnalyticsEvent & { session_id?: string | null }
export type Breakdown = { key: string; count: number }[]
export const FEATURE_LABELS: Record<string, string> = {
  contract_loaded: 'Source loaded', template_selected: 'Template selected',
  ai_generation_started: 'AI generation started', ai_generation_succeeded: 'AI draft received', ai_generation_failed: 'AI generation failed',
  deployment_started: 'Deployment started', deployment_succeeded: 'Deployment reported successful', deployment_pending: 'Deployment pending', deployment_failed: 'Deployment failed',
  read_method_called: 'Contract read requested', read_method_succeeded: 'Contract read completed', read_method_failed: 'Contract read failed',
  write_method_succeeded: 'Contract write reported successful', application_saved: 'Application saved', contract_forked: 'Source copied',
  contract_verified: 'Source matched', network_selected: 'Environment selected', faucet_opened: 'Faucet opened', builders_viewed: 'Builders opened',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const increment = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) || 0) + 1)
const ranked = (map: Map<string, number>): Breakdown => [...map].map(([key, count]) => ({ key, count })).sort((a,b) => b.count-a.count || a.key.localeCompare(b.key))
const dimension = (value: unknown) => typeof value === 'string' && value.length <= 253 ? value : 'unknown'

/** Aggregates observations, without returning session IDs or treating them as people. */
export function buildUsage(events: UsageEvent[], days: number, now = new Date()) {
  const range = recentUtcRange(now, days)
  const buckets = new Map<string, { date: string; views: number; actions: number; sessions: Set<string> }>()
  for (let at = Date.parse(range.start+'T00:00:00Z'); at <= Date.parse(range.end+'T00:00:00Z'); at+=86400000) {
    const date = new Date(at).toISOString().slice(0,10)
    buckets.set(date, { date, views:0, actions:0, sessions:new Set() })
  }
  const sessions = new Set<string>(), pages = new Map<string,number>(), features = new Map<string,number>(), networks = new Map<string,number>(), templates = new Map<string,number>(), countries = new Map<string,number>(), devices = new Map<string,number>(), browsers = new Map<string,number>(), referrers = new Map<string,number>()
  const hours = Array.from({length:7},()=>Array<number>(24).fill(0))
  let views=0,actions=0,failures=0,withSession=0,withCountry=0,withDevice=0,firstDimensionAt:string|null=null
  let lastEventAt:string|null=null
  const accepted: UsageEvent[]=[]
  for (const event of events) {
    const time=Date.parse(event.created_at),date=event.created_at.slice(0,10),bucket=buckets.get(date)
    if (!bucket || !Number.isFinite(time) || time>now.getTime()) continue
    const path=safeAnalyticsPath(event.metadata?.path) || 'unknown'
    if (path==='/admin' || path.startsWith('/admin/')) continue
    accepted.push(event)
    if (!lastEventAt || event.created_at>lastEventAt) lastEventAt=event.created_at
    const hasSession=typeof event.session_id==='string' && UUID.test(event.session_id)
    if (hasSession) { sessions.add(event.session_id!);bucket.sessions.add(event.session_id!);withSession++ }
    hours[(new Date(time).getUTCDay()+6)%7][new Date(time).getUTCHours()]++
    if (event.event_name==='page_viewed') {
      views++;bucket.views++;increment(pages,path)
      const recordedCountry=dimension(event.metadata?.country)
      const country=/^[A-Z]{2}$/.test(recordedCountry) && recordedCountry!=='XX' ? recordedCountry : 'unknown'
      const recordedDevice=dimension(event.metadata?.device)
      const device=['mobile','tablet','desktop','automated'].includes(recordedDevice)?recordedDevice:'unknown'
      const recordedBrowser=dimension(event.metadata?.browser)
      increment(countries,country);increment(devices,device);increment(browsers,['Edge','Firefox','Chrome','Safari','Other'].includes(recordedBrowser)?recordedBrowser:'unknown')
      const referrer=safeReferrer(dimension(event.metadata?.referrer)) || 'unknown'
      if (referrer!=='internal') increment(referrers,referrer)
      if (/^[A-Z]{2}$/.test(country) && country!=='XX') withCountry++
      if (device!=='unknown') withDevice++
      if (event.metadata?.ingest_version===3 && (!firstDimensionAt || event.created_at<firstDimensionAt)) firstDimensionAt=event.created_at
    } else {
      actions++;bucket.actions++;increment(features,event.event_name)
      if (/failed|error/.test(event.event_name)) failures++
      if (event.network) increment(networks,event.network)
      if (event.template_id) increment(templates,event.template_id)
    }
  }
  const count=(name:string)=>features.get(name)||0
  return { range, days, lastEventAt, firstDimensionAt,
    summary:{views,actions,sessions:sessions.size,failures,events:accepted.length},
    coverage:{withSession,withCountry,withDevice,views},
    daily:[...buckets.values()].map(({sessions,...day})=>({...day,sessions:sessions.size})),
    pages:ranked(pages),features:ranked(features),networks:ranked(networks),templates:ranked(templates),countries:ranked(countries),devices:ranked(devices),browsers:ranked(browsers),referrers:ranked(referrers),hours,
    workflow:[{key:'Deployment started',count:count('deployment_started')},{key:'Reported successful',count:count('deployment_succeeded')},{key:'Pending',count:count('deployment_pending')},{key:'Failed',count:count('deployment_failed')}],
    recent:accepted.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,20).map(event=>({name:event.event_name,date:event.created_at,network:event.network,path:safeAnalyticsPath(event.metadata?.path)})),
  }
}
export type Usage = ReturnType<typeof buildUsage>
