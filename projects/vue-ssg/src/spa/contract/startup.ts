/**
 * Start-up scenarios: an opt-in `?startup=` query parameter that runs the
 * SPA's start-up chain before and after shortening it, in the same build, so
 * the two levers can be compared on the same page:
 *
 * - `default` (no parameter): the chain as the app ships it. Flags are local,
 *   there is no remote config, and one parallel group fetches the session data.
 * - `serial`: the chain before it was fixed. After the handshake, the app
 *   awaits remote feature flags, then remote config, and only then starts the
 *   parallel group. Each awaited call pays a round trip to the origin plus the
 *   server's own wait, one after the other.
 * - `fixed`: the same two calls, the same features and data, shortened:
 *   1. local flag defaults, with the remote flags refreshed in the background
 *      (never awaited, and never applied to a form the customer is filling in);
 *   2. the config request joins the parallel group instead of waiting in front of it.
 *
 * The prerendered page reads the same parameter in its client upgrade, so a
 * scenario moves Ready in both entries and leaves the prerendered paint alone.
 *
 * Canonical in `contract/`, kept in sync by `scripts/check-sync.ts`.
 */

export type StartupScenario = 'default' | 'serial' | 'fixed'

export const STARTUP_SCENARIOS: readonly StartupScenario[] = ['default', 'serial', 'fixed']

/** The scenario the URL asks for; anything else is the default chain. */
export function parseStartupScenario(search: string): StartupScenario {
  const value = new URLSearchParams(search).get('startup')
  return value === 'serial' || value === 'fixed' ? value : 'default'
}

/** The two calls the scenarios add, served by the mock API (edge server, preview servers). */
export const STARTUP_API = {
  flags: '/api/flags',
  config: (market: string) => `/api/${market}/config`,
} as const

/**
 * The server's own wait before it answers, on top of the round trip to the
 * origin. Assumed, not measured: a remote flags service that answers in a
 * fraction of a second, and a fast config service. The edge server applies them.
 */
export const SERVER_WAIT_MS = { flags: 120, config: 20 } as const

/** What the config call returns. The demo checkout doesn't read it: the step stands for its cost. */
export interface RemoteConfig {
  market: string
  requestTimeoutMs: number
  retries: number
  supportPath: string
}
