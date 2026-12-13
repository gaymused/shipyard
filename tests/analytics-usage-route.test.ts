import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const mocks=vi.hoisted(()=>({ configured:vi.fn(), rate:vi.fn(), page:vi.fn(), select:vi.fn() }))
vi.mock('@/lib/supabase/server',()=>({isSupabaseConfigured:mocks.configured,getSupabaseAdmin:()=>({from:()=>({select:mocks.select})})}))
vi.mock('@/lib/ratelimit',()=>({getClientIp:()=> 'test-client',rateLimit:mocks.rate}))
import { GET } from '@/app/api/admin/usage/route'

beforeEach(()=>{
  vi.clearAllMocks()
  mocks.configured.mockReturnValue(true)
  mocks.rate.mockResolvedValue({allowed:true})
  const query={gte:()=>query,lte:()=>query,order:()=>query,range:mocks.page}
  mocks.select.mockReturnValue(query)
  mocks.page.mockResolvedValue({data:[],error:null})
})
const request=(query='')=>new NextRequest('https://genshipyard.com/api/admin/usage'+query)
describe('public aggregate reporting route',()=>{
  it('returns an explicit configuration gap and validates bounded date ranges',async()=>{
    expect((await GET(request('?days=365'))).status).toBe(400)
    expect(mocks.rate).not.toHaveBeenCalled()
    mocks.configured.mockReturnValue(false)
    const response=await GET(request())
    expect(await response.json()).toEqual({configured:false,usage:null})
    expect(response.headers.get('cache-control')).toContain('no-store')
  })
  it('returns calendar aggregates without selecting wallet identities',async()=>{
    const response=await GET(request('?days=7'))
    const body=await response.json()
    expect(response.status).toBe(200)
    expect(body.usage.daily).toHaveLength(7)
    expect(body.usage.summary.events).toBe(0)
    expect(mocks.select.mock.calls[0][0]).not.toMatch(/wallet|contract_address|user_agent/)
  })
  it('distinguishes rate limits and storage failure from an empty dataset',async()=>{
    mocks.rate.mockResolvedValueOnce({allowed:false})
    expect((await GET(request())).status).toBe(429)
    mocks.page.mockResolvedValue({data:null,error:{message:'private database diagnostic'}})
    const response=await GET(request())
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private database diagnostic')
  })
})
