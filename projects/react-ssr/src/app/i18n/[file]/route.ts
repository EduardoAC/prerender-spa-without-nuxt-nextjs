import { fixtureResponse } from '@/checkout/fixtures'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  return fixtureResponse('i18n', file)
}
