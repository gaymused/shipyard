import { NextResponse } from 'next/server'
import { getProductCatalog } from '@/lib/products/catalog'

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Cache-Control': 'public, max-age=60' }
export function GET() { return NextResponse.json(getProductCatalog(), { headers }) }
export function OPTIONS() { return new NextResponse(null, { status: 204, headers }) }
