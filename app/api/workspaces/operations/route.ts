import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { safeRequestError } from '@/lib/server/http'
import { workspaceId } from '@/lib/workspaces/input'
import {
  authorizeWorkspace,
  privateWorkspaceHeaders as headers,
  workspaceDatabaseError
} from '@/lib/workspaces/authorize'
import { operationsSummary } from '@/lib/workspaces/operations-summary'

export async function GET(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, false, 'operations'),
      workspace = workspaceId(req.nextUrl.searchParams.get('workspaceId')),
      db = getSupabaseAdmin()
    const current = await db.rpc('read_wallet_workspace', {
      p_workspace: workspace,
      p_actor: actor
    })
    workspaceDatabaseError(current.error)
    const transactions = current.data.transactions
    const batches: Array<typeof transactions> = []
    for (let offset = 0; offset < transactions.length; offset += 20)
      batches.push(transactions.slice(offset, offset + 20))
    const snapshots: Parameters<typeof operationsSummary>[1] = []
    for (let offset = 0; offset < batches.length; offset += 2) {
      const results = await Promise.all(
        batches.slice(offset, offset + 2).map(async (batch) => {
          const filter = batch
            .map((tx: { environment_id: string; tx_id: string }) => {
              if (
                !/^[a-z-]+:0x[0-9a-f]{64}$/.test(tx.environment_id) ||
                !/^0x[0-9a-f]{64}$/.test(tx.tx_id)
              )
                throw new Error('Invalid recorded transaction identity')
              return `and(environment_id.eq.${tx.environment_id},tx_id.eq.${tx.tx_id})`
            })
            .join(',')
          const result = await db
            .from('transaction_receipt_observations')
            .select('environment_id,tx_id,phase,details,observed_at')
            .or(filter)
            .order('observed_at', { ascending: false })
            .limit(batch.length * 8)
          if (result.error) throw new Error('Recorded settlement unavailable')
          return result.data ?? []
        })
      )
      for (const result of results) snapshots.push(...result)
    }
    return NextResponse.json(operationsSummary(transactions, snapshots), { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
