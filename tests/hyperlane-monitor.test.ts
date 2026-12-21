import { expect, it, vi } from 'vitest'
import { hyperlaneSettlementMonitor } from '@/lib/bridge/hyperlane-monitor'
import { verifyHyperlaneSettlement } from '@/lib/bridge/hyperlane-settlement'
import type { HyperlaneSettlementPolicy } from '@/lib/bridge/hyperlane-settlement'
vi.mock('@/lib/bridge/hyperlane-settlement', () => ({ verifyHyperlaneSettlement: vi.fn() }))
const identity = { routeId: 'fixture', routeVersion: '1', providerId: 'hyperlane', sourceChain: 'source-fixture', destinationChain: 'destination-fixture', messageId: 'message-fixture', sourceTransaction: 'original-fixture' }
function fixture() {
 const policy = { identity } as HyperlaneSettlementPolicy, values = new Map<string,string>(), order: string[] = []
 const redis = { get: vi.fn(async (key:string) => values.get(key) ?? null), eval: vi.fn(async (_script:string, keys:string[], args:string[]) => {
  order.push(keys[0].includes(':evidence:') ? 'evidence' : 'journal')
  if ((values.get(keys[0]) ?? '') !== args[0]) return 'conflict'
  values.set(keys[0],args[1]); return 'stored'
 }) }
 vi.mocked(verifyHyperlaneSettlement).mockReturnValue({ status:'verified',executionEnabled:false, observations:[
  { identity,observedAt:99,kind:'source-confirmed' },
  { identity,observedAt:100,kind:'destination-verified',destinationProof:{independentlyVerified:true,messageId:identity.messageId,destinationChain:identity.destinationChain} },
 ] })
 const deps={ authorizeMonitoring:vi.fn(async()=>true), observe:vi.fn(async()=>({source:[],destination:[]})),now:()=>100 }
 return {policy,values,order,redis,deps,monitor:()=>hyperlaneSettlementMonitor(policy,redis,deps)}
}
it('archives before lifecycle reduction and retains immutable original policy through restart', async()=>{
 const f=fixture(), monitor=f.monitor(); f.policy.identity={...identity,routeId:'mutated'}
 const result=await monitor.reconcile(); expect(result.status).toBe('recorded');expect(f.order).toEqual(['evidence','journal','journal'])
 if(result.status!=='recorded')throw Error()
 expect(result.state.destinationVerified).toBe(true);expect(result.executionEnabled).toBe(false)
 const archived=JSON.parse(f.values.get(result.evidenceKey)!);expect(archived.policy.identity.routeId).toBe('fixture')
 expect((await monitor.reconcile()).status).toBe('recorded');expect(f.order).toHaveLength(3)
})
it('does not update lifecycle when evidence persistence is ambiguous',async()=>{
 const f=fixture(), original=f.redis.eval.getMockImplementation()!
 f.redis.eval.mockImplementation(async(...args)=>{await original(...args);throw Error('lost response')})
 const result=await f.monitor().reconcile();expect(result.status).toBe('unknown');expect(f.order).toEqual(['evidence'])
 expect(result.executionEnabled).toBe(false)
})
it('retains original reference after partial lifecycle write failure',async()=>{
 const f=fixture(), original=f.redis.eval.getMockImplementation()!
 f.redis.eval.mockImplementation(async(...args)=>{if(f.order.length===2)throw Error('storage unavailable');return original(...args)})
 const result=await f.monitor().reconcile();expect(result).toMatchObject({status:'unknown',identity,executionEnabled:false})
 expect(f.order).toEqual(['evidence','journal'])
 f.redis.eval.mockImplementation(original)
 expect((await f.monitor().reconcile()).status).toBe('recorded')
})
it('rejects conflicting archived protocol packets without overwriting',async()=>{
 const f=fixture(), monitor=f.monitor();const first=await monitor.reconcile();expect(first.status).toBe('recorded')
 if(first.status!=='recorded')throw Error();f.values.set(first.evidenceKey,'conflict')
 expect((await monitor.reconcile()).status).toBe('unknown');expect(f.values.get(first.evidenceKey)).toBe('conflict');expect(f.order).toHaveLength(3)
})
it('never accepts unverified protocol observations or lost monitoring authority',async()=>{
 const f=fixture();vi.mocked(verifyHyperlaneSettlement).mockReturnValue({status:'unknown',executionEnabled:false,reason:'Settlement verification unavailable or inconsistent.'})
 expect((await f.monitor().reconcile()).status).toBe('unknown');expect(f.order).toEqual([])
 f.deps.authorizeMonitoring.mockResolvedValue(false);expect((await f.monitor().reconcile()).status).toBe('unknown');expect(f.order).toEqual([])
})
