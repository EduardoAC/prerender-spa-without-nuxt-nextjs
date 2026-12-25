// Server side, per request: the page model from the host and query, then one
// parallel group of API calls, then payments resolution. (The translations
// aren't an API call: @nuxtjs/i18n loads them from i18n/locales/.) The result is
// serialised into the Nuxt payload, so the browser makes no API calls.
import { parseUrlSettings, type UrlSettings } from '~/contract/handshake'
import markets from '~/contract/markets.json'
import { type MarketsConfig, type PageModel, resolvePageModel, resolvePageModelOrDefault } from '~/contract/page-model'
import { type ResolvedMethod, resolvePayments } from '~/payments/resolve'
import type { Eligibility, Player } from '~/services/api'
import { STATIC_FLAGS } from '~/services/flags'

export const MARKETS = markets as MarketsConfig

export interface CheckoutData {
  page: PageModel
  /** False when the URL didn't name a valid combination and defaults were used. */
  exact: boolean
  url: UrlSettings
  player: Player
  eligibility: Eligibility
  methods: ResolvedMethod[]
  defaultMethod: string
  /** Server time spent waiting for the API, for Server-Timing. */
  apiMs: number
}

export type GetJson = <T>(path: string) => Promise<T>

export async function loadCheckout(url: { host: string; pathname: string; search: string }, getJson: GetJson): Promise<CheckoutData> {
  const input = { host: url.host, pathname: url.pathname, search: url.search }
  const exact = resolvePageModel(input, MARKETS).ok
  const page = resolvePageModelOrDefault(input, MARKETS)
  const urlSettings = parseUrlSettings(url.search)
  const started = performance.now()
  const [player, eligibility] = await Promise.all([
    getJson<Player>(`/api/${page.market}/player`),
    getJson<Eligibility>(`/api/${page.market}/eligibility?journey=${page.journey}`),
  ])
  const apiMs = performance.now() - started
  const resolution = resolvePayments({
    market: MARKETS.markets[page.market]!,
    journey: page.journey,
    eligibility,
    flags: STATIC_FLAGS,
    preselected: urlSettings.preselectedMethod,
  })
  if (!resolution.defaultMethod) throw new Error(`No payment method available for ${page.market}/${page.journey}`)
  return { page, exact, url: urlSettings, player, eligibility, methods: resolution.methods, defaultMethod: resolution.defaultMethod, apiMs }
}
