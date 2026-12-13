import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { collectPaginatedRows } from '@/lib/analytics/paginate'
import { recentUtcRange } from '@/lib/analytics/adminMetrics'
import { buildUsage, type UsageEvent } from '@/lib/analytics/usage'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control':'private, no-store' }
export async function GET(req: NextRequest) {
  const days=Number(req.nextUrl.searchParams.get('days') || '30')
  if (![7,30,60].includes(days)) return NextResponse.json({error:'Choose 7, 30, or 60 days.'},{status:400,headers})
  const limit=await rateLimit(`operations-usage:${getClientIp(req)}`,20,60,{requireDurable:process.env.NODE_ENV==='production'})
  if (!limit.allowed) return NextResponse.json({error:'Analytics is temporarily unavailable. Try again shortly.'},{status:limit.unavailable?503:429,headers})
  if (!isSupabaseConfigured()) return NextResponse.json({configured:false,usage:null},{headers})
  const now=new Date(),range=recentUtcRange(now,days)
  try {
    const result=await collectPaginatedRows<UsageEvent>(async(from,to)=>{
      const {data,error}=await getSupabaseAdmin().from('analytics_events')
        .select('id,event_name,session_id,network,template_id,metadata,created_at')
        .gte('created_at',range.start+'T00:00:00.000Z').lte('created_at',now.toISOString())
        .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to)
      if(error) throw error
      return (data||[]) as UsageEvent[]
    },{pageSize:1000,maxRows:50000})
    return NextResponse.json({configured:true,usage:buildUsage(result.rows,days,now),truncated:result.truncated,generatedAt:now.toISOString()},{headers})
  } catch {
    return NextResponse.json({error:'Recorded analytics could not be loaded. Retry shortly.'},{status:503,headers})
  }
}
