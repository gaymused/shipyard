import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { DEFAULT_NETWORK, isNetworkId } from '@/lib/genlayer/networks'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { record } from '@/lib/genlayer/rpc'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Next-Cursor,X-Total-Count,X-Coverage'
}
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}
export type ContractEntry = {
  id: string
  address: string
  network: string
  verified: boolean
  deployer: string | null
  deployedAt: string | null
  methods: string[]
  environmentId: string
  sourceHash: string | null
  compatibility: string
  sourceProvenance: string
  applicationName: string | null
  applicationPurpose: string | null
  applicationCategory: string | null
  applicationMaintenance: string | null
  recordedUsage?: {
    successfulWrites: string
    submittingWallets: string
    lastObservedAt: string | null
  } | null
}
type Cursor = {
  offset: number
  snapshot: string
  network: string
  query: string
  matched: boolean
  sort?: string
  category?: string
  maintenance?: string
}

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams
  const network = params.get('network') ?? DEFAULT_NETWORK
  const query = (params.get('q') ?? '').trim().toLowerCase()
  const matched = params.get('matched') === 'true'
  const sort = params.get('sort') ?? 'newest'
  const category = (params.get('category') ?? '').trim().toLowerCase()
  const maintenance = params.get('maintenance') ?? ''
  if (
    category.length > 60 ||
    /[\u0000-\u001f\u007f]/.test(category) ||
    !['', 'active', 'maintenance', 'retired', 'unreported'].includes(maintenance)
  )
    return NextResponse.json(
      {
        error:
          'Choose a category of up to sixty characters and a supported publisher maintenance status.'
      },
      { status: 400, headers: CORS }
    )
  if (!['newest', 'oldest', 'name'].includes(sort))
    return NextResponse.json(
      { error: 'Choose newest, oldest, or application-name ordering.' },
      { status: 400, headers: CORS }
    )
  if (!isNetworkId(network) || network === 'localnet')
    return NextResponse.json(
      { error: 'Choose a valid hosted environment.' },
      { status: 400, headers: CORS }
    )
  const addressQuery = query.startsWith('0x')
  if (
    query.length > 120 ||
    /[\u0000-\u001f\u007f]/.test(query) ||
    (addressQuery && !/^0x[0-9a-f]{1,40}$/.test(query))
  )
    return NextResponse.json(
      {
        error:
          'Use an application name up to 120 characters or a valid address prefix beginning with 0x.'
      },
      { status: 400, headers: CORS }
    )
  const limit = params.get('limit') ? Number(params.get('limit')) : 24
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
    return NextResponse.json(
      { error: 'Page size must be between 1 and 50.' },
      { status: 400, headers: CORS }
    )
  let cursor: Cursor = {
    offset: 0,
    snapshot: new Date().toISOString(),
    network,
    query,
    matched,
    sort,
    category,
    maintenance
  }
  if (params.get('cursor')) {
    try {
      if (params.get('cursor')!.length > 1024) throw new Error('Too large')
      cursor = JSON.parse(atob(params.get('cursor')!)) as Cursor
      const stamp = Date.parse(cursor.snapshot)
      if (
        !Number.isSafeInteger(cursor.offset) ||
        cursor.offset < 0 ||
        cursor.offset > 10000 ||
        !Number.isFinite(stamp) ||
        stamp > Date.now() + 30000 ||
        stamp < Date.now() - 86400000 ||
        cursor.network !== network ||
        cursor.query !== query ||
        cursor.matched !== matched ||
        (cursor.sort ?? 'newest') !== sort ||
        (cursor.category ?? '') !== category ||
        (cursor.maintenance ?? '') !== maintenance
      )
        throw new Error('Invalid cursor')
    } catch {
      return NextResponse.json(
        { error: 'The page cursor is invalid or expired. Refresh the results.' },
        { status: 400, headers: CORS }
      )
    }
  }
  if (!isSupabaseConfigured())
    return NextResponse.json(
      { error: 'The recorded deployment catalog is not configured.' },
      { status: 503, headers: CORS }
    )
  try {
    let request = getSupabaseAdmin()
      .rpc('catalog_deployments_at_time', { p_snapshot: cursor.snapshot }, { count: 'exact' })
      .select(
        'id,address,network,deployer_wallet,source_matched,deployed_at,confirmed_at,environment_id,source_hash,compatibility,source_provenance,methods,application_name,application_purpose,application_category,application_maintenance'
      )
      .eq('network', network)
      .lte('confirmed_at', cursor.snapshot)
    if (query)
      request = addressQuery
        ? request.or(`address.ilike.${query}%,deployer_wallet.ilike.${query}%`)
        : request.ilike('application_name', `%${query.replace(/[\\%_]/g, '\\$&')}%`)
    if (matched) request = request.eq('source_matched', true)
    if (category)
      request = request.ilike('application_category', category.replace(/[\\%_]/g, '\\$&'))
    if (maintenance)
      request =
        maintenance === 'unreported'
          ? request.is('application_maintenance', null)
          : request.eq('application_maintenance', maintenance)
    if (sort === 'name')
      request = request.order('application_name', { ascending: true, nullsFirst: false })
    const { data, count, error } = await request
      .order('confirmed_at', { ascending: sort === 'oldest' })
      .order('id')
      .range(cursor.offset, cursor.offset + limit - 1)
    if (error || (data !== null && !Array.isArray(data))) throw new Error('Catalog unavailable')
    const entries: ContractEntry[] = (Array.isArray(data) ? data : []).map((raw) => {
      const item = record(raw)
      return {
        id: String(item.id),
        address: String(item.address),
        network: String(item.network),
        verified: item.source_matched === true,
        deployer: typeof item.deployer_wallet === 'string' ? item.deployer_wallet : null,
        deployedAt: typeof item.deployed_at === 'string' ? item.deployed_at : null,
        methods: Array.isArray(item.methods)
          ? item.methods
              .filter((method): method is string => typeof method === 'string')
              .slice(0, 100)
          : [],
        environmentId: String(item.environment_id),
        sourceHash: typeof item.source_hash === 'string' ? item.source_hash : null,
        compatibility: String(item.compatibility),
        sourceProvenance: String(item.source_provenance),
        applicationName: typeof item.application_name === 'string' ? item.application_name : null,
        applicationPurpose:
          typeof item.application_purpose === 'string' ? item.application_purpose : null,
        applicationCategory:
          typeof item.application_category === 'string' ? item.application_category : null,
        applicationMaintenance:
          typeof item.application_maintenance === 'string' ? item.application_maintenance : null
      }
    })
    if (entries.length) {
      const observed = await getSupabaseAdmin().rpc('read_recorded_application_usage', {
        p_deployments: entries.map((entry) => entry.id)
      })
      const usage = new Map(
        (!observed.error && Array.isArray(observed.data) ? observed.data : []).map(
          (item: Record<string, unknown>) => [item.deployment_id, item]
        )
      )
      for (const entry of entries) {
        const item = usage.get(entry.id)
        entry.recordedUsage =
          item &&
          typeof item.successful_writes === 'string' &&
          /^\d+$/.test(item.successful_writes) &&
          typeof item.submitting_wallets === 'string' &&
          /^\d+$/.test(item.submitting_wallets)
            ? {
                successfulWrites: item.successful_writes,
                submittingWallets: item.submitting_wallets,
                lastObservedAt:
                  typeof item.last_observed_at === 'string' ? item.last_observed_at : null
              }
            : null
      }
    }
    const next =
      count !== null && cursor.offset + entries.length < count
        ? btoa(JSON.stringify({ ...cursor, offset: cursor.offset + entries.length }))
        : ''
    return NextResponse.json(entries, {
      headers: {
        ...CORS,
        'Cache-Control': 'no-store',
        'X-Next-Cursor': next,
        'X-Total-Count': String(count ?? entries.length),
        'X-Coverage': 'Confirmed records in Shipyard; not a complete network index'
      }
    })
  } catch {
    return NextResponse.json(
      { error: 'Recorded deployments are temporarily unavailable. Retry later.' },
      { status: 503, headers: CORS }
    )
  }
}
