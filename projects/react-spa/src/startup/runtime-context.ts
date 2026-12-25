import { parseUrlSettings, type Theme, type UrlSettings } from '@/contract/handshake'
import markets from '@/contract/markets.json'
import { type MarketsConfig, type PageModel, resolvePageModel, resolvePageModelOrDefault } from '@/contract/page-model'
import { parseStartupScenario, type StartupScenario } from '@/contract/startup'

export const MARKETS = markets as MarketsConfig

/** Everything the app knows from where it was loaded: host, path and query. */
export interface RuntimeContext {
  variant: string
  entry: 'spa' | 'ssg' | 'ssr'
  /** The build's own version (package.json). */
  version: string
  page: PageModel
  /** False when the URL didn't name a valid combination and defaults were used. */
  exact: boolean
  theme: Theme
  url: UrlSettings
  /** The opt-in start-up scenario (`?startup=serial|fixed`); `default` is the chain as shipped. */
  startup: StartupScenario
}

export interface LocationLike {
  host: string
  pathname: string
  search: string
}

/**
 * Market from the host, locale and journey from the query, theme and
 * host-channel overrides from the query too. Never from the router path:
 * the browser URL is the versioned file, whatever page it shows.
 */
export function resolveRuntimeContext(location: LocationLike, build = { variant: __PRERENDER_PAY_VARIANT__, entry: __PRERENDER_PAY_ENTRY__, version: __APP_VERSION__ }): RuntimeContext {
  const input = { host: location.host, pathname: location.pathname, search: location.search }
  const exact = resolvePageModel(input, MARKETS).ok
  const page = resolvePageModelOrDefault(input, MARKETS)
  const url = parseUrlSettings(location.search)
  return { ...build, page, exact, theme: url.theme ?? 'light', url, startup: parseStartupScenario(location.search) }
}
