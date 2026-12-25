// SSR start-up, server side, per request:
//   host + query → page model → player, eligibility, translations (one parallel group)
//   → payments → render the client checkout with the data (it makes the
//   request's own i18next instance from the messages) → Server-Timing
// The browser then hydrates, runs the settings handshake and reports Ready.
import { headers } from 'next/headers'
import { type CheckoutData, loadCheckout } from '@/checkout/load'
import { recordApiTime } from '@/checkout/server-timing'
import { CheckoutClient } from './CheckoutClient'

export const dynamic = 'force-dynamic'

type Query = Record<string, string | string[] | undefined>

function toSearch(query: Query): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : value == null ? [] : [value]) params.append(key, item)
  }
  const search = params.toString()
  return search ? `?${search}` : ''
}

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ path?: string[] }>; searchParams: Promise<Query> }) {
  const [{ path = [] }, query, requestHeaders] = await Promise.all([params, searchParams, headers()])
  const host = requestHeaders.get('host') ?? ''
  // Over HTTP to the API: the edge's mock API (API_BASE, with its server-side
  // latency) or, standalone, this server's own mock routes.
  const apiBase = process.env.API_BASE || `http://127.0.0.1:${process.env.PORT ?? 3002}/react-ssr`
  const forwarded: Record<string, string> = {}
  const cookie = requestHeaders.get('cookie')
  if (cookie) forwarded.cookie = cookie

  async function getJson<T>(apiPath: string): Promise<T> {
    const response = await fetch(`${apiBase}${apiPath}`, { headers: { ...forwarded, 'x-prerender-pay-origin': 'server', accept: 'application/json' }, cache: 'no-store' })
    if (!response.ok) throw new Error(`GET ${apiPath} → ${response.status}`)
    return (await response.json()) as T
  }

  let data: CheckoutData | null = null
  let error: string | null = null
  try {
    data = await loadCheckout({ host, pathname: `/react-ssr/${path.join('/')}`, search: toSearch(query) }, getJson)
    recordApiTime(requestHeaders.get('x-prerender-pay-request-id'), data.apiMs)
  } catch (failure) {
    error = failure instanceof Error ? failure.message : String(failure)
  }
  return <CheckoutClient data={data} error={error} />
}
