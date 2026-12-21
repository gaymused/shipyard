import { expect, it, vi } from 'vitest'
import { hyperlaneSettlementMonitor } from '@/lib/bridge/hyperlane-monitor'
import { hyperlaneSettlementFixture } from './fixtures/hyperlane-settlement'
function setup() {
 const f=hyperlaneSettlementFixture(), values=new Map<string,string>(); let writes=0
 const store={get:vi.fn(async(key:string)=>values.get(key)??null),eval:vi.fn(async(_script:string,keys:string[],args:string[])=>{
  if((values.get(keys[0])??'')!==args[0])return 'conflict';values.set(keys[0],args[1]);writes++;return 'stored'
 })}
 const deps={authorizeMonitoring:async()=>true,observe:async()=>({source:f.source,destination:f.destination}),now:()=>f.now}
 return {f,values,store,deps,writes:()=>writes,monitor:()=>hyperlaneSettlementMonitor(f.policy,store,deps)}
}
it('composes real protocol verification and bounds100 advancing polls to one immutable packet and two journal events',async()=>{
 const s=setup(), monitor=s.monitor();expect((await monitor.reconcile()).status).toBe('recorded')
 for(let i=0;i<100;i++){s.f.now++;expect((await monitor.reconcile()).status).toBe('recorded')}
 expect(s.values.size).toBe(2);expect(s.writes()).toBe(3)
 const historical=await s.monitor().retained();expect(historical.status).toBe('historical')
 if(historical.status!=='historical')throw Error()
 expect(historical.packet.destination[0].receipt.transactionHash).toBe(s.f.destination[0].receipt.transactionHash)
 s.f.now=10001;expect((await monitor.reconcile()).status).toBe('unknown')
 expect((await monitor.retained()).status).toBe('historical')
})
it('keeps current state unknown after immutable archive or lifecycle capacity conflict',async()=>{
 const s=setup(),monitor=s.monitor();expect((await monitor.reconcile()).status).toBe('recorded')
 const key=[...s.values.keys()].find(key=>key.includes(':evidence:'))!;const original=s.values.get(key)!
 s.values.set(key,'{}');expect((await monitor.reconcile()).status).toBe('unknown');expect(s.values.get(key)).toBe('{}')
 s.values.set(key,original);s.store.get.mockImplementation(async key=>key.includes(':journal:')?'invalid':s.values.get(key)??null)
 expect((await monitor.reconcile()).status).toBe('unknown');expect(s.values.size).toBe(2)
})
it('aborts acquisition after bounded timeout without archive or execution',async()=>{
 vi.useFakeTimers()
 try{const s=setup();let signal:AbortSignal|undefined
 const monitor=hyperlaneSettlementMonitor(s.f.policy,s.store,{...s.deps,observe:async value=>{signal=value;return new Promise(()=>{})}})
 const result=monitor.reconcile();await vi.advanceTimersByTimeAsync(15001)
 expect(await result).toMatchObject({status:'unknown',executionEnabled:false});expect(signal?.aborted).toBe(true);expect(s.values.size).toBe(0)
 }finally{vi.useRealTimers()}
})
it('ignores unexpected packet fields rather than replacing the pinned server policy',async()=>{
 const s=setup()
 const monitor=hyperlaneSettlementMonitor(s.f.policy,s.store,{...s.deps,observe:async()=>({...await s.deps.observe(),policy:{identity:{routeId:'attacker'}},policyDigest:'attacker',version:999})})
 const result=await monitor.reconcile();expect(result.status).toBe('recorded')
 if(result.status!=='recorded')throw Error()
 const archived=JSON.parse(s.values.get(result.evidenceKey)!);expect(archived.policy.identity.routeId).toBe(s.f.policy.identity.routeId);expect(archived.version).toBe(1)
})
it('bounds unavailable archive storage without creating lifecycle records',async()=>{
 vi.useFakeTimers()
 try{const s=setup();s.store.get.mockImplementation(async()=>new Promise(()=>{}))
 const result=s.monitor().reconcile();await vi.advanceTimersByTimeAsync(5001)
 expect(await result).toMatchObject({status:'unknown',executionEnabled:false});expect(s.store.eval).not.toHaveBeenCalled()
 }finally{vi.useRealTimers()}
})
