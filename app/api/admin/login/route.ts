import { NextResponse } from 'next/server'

// Compatibility response for clients predating the public operations dashboard.
export async function POST() {
  return NextResponse.json(
    { error: 'Administrator sign-in has been retired. Open /admin directly.' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } }
  )
}
