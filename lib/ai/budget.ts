import 'server-only'
import { getRedis } from '@/lib/redis'
import { dollarsToUnits } from './generation'

export async function reserveDailyGenerationBudget(units: bigint): Promise<void> {
  if (units < 0n) throw new Error('A generation reservation cannot be negative.')
  if (units === 0n) return
  const configured = process.env.GENERATION_DAILY_BUDGET_USD?.trim()
  if (!configured) throw new Error('The generation service has no configured daily budget.')
  const maximum = dollarsToUnits(configured),
    redis = getRedis()
  if (!redis || maximum <= 0n)
    throw new Error('Durable generation budget enforcement is unavailable.')
  const key = `generation:budget:${new Date().toISOString().slice(0, 10)}`
  const result: unknown = await redis.eval(
    `local used = tonumber(redis.call('GET',KEYS[1]) or '0'); local amount = tonumber(ARGV[1]); local maximum = tonumber(ARGV[2]); if used + amount > maximum then return 0; end; redis.call('INCRBY',KEYS[1],ARGV[1]); redis.call('EXPIRE',KEYS[1],172800); return 1`,
    [key],
    [units.toString(), maximum.toString()]
  )
  if (result !== 1) throw new Error('The generation service has reached its daily budget.')
}
