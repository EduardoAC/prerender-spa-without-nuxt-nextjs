import { fixtureResponse } from '@/checkout/fixtures'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ market: string }> }) {
  const { market } = await params
  return fixtureResponse('player', `${market}.json`)
}
