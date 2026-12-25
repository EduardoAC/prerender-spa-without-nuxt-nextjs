import type { NextRequest } from 'next/server'
import { fixtureResponse } from '@/checkout/fixtures'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ market: string }> }) {
  const { market } = await params
  const journey = request.nextUrl.searchParams.get('journey') ?? 'deposit'
  return fixtureResponse('eligibility', `${market}-${journey}.json`)
}
