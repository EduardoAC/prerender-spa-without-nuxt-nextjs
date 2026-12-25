// The lab's pure part: what a run request may ask for, and who may ask.
// scripts/lab.ts serves it; the tests use it directly.
import { STARTUP_SCENARIOS, type StartupScenario } from '../src/contract/startup.ts'

export const VARIANT_IDS = ['vue-spa', 'vue-ssg', 'vue-ssr', 'react-spa', 'react-ssg', 'react-ssr'] as const
export const CPU_RATES = [1, 2, 4, 6] as const

export interface MarketsFile {
  markets: Record<string, { locales: string[] }>
  journeys: string[]
}

export interface LabRequest {
  variant: (typeof VARIANT_IDS)[number]
  page: { market: string; locale: string; journey: string }
  /** The opt-in start-up scenario (`?startup=`), one of a fixed list. */
  startup: StartupScenario
  /** CPU slowdown, through the Chrome DevTools Protocol. */
  cpu: number
  /** Passed to the edge as is; the edge validates and clamps it. */
  session: { profile: string; cache: 'warm' | 'cold'; latency?: { edge: number; origin: number; server: number }; downloadKbps?: number; flagsWaitMs?: number }
}

/**
 * Checks a POST /lab/run body. The lab drives a real browser, so it only ever
 * loads a known variant's page on the edge: nothing in the request becomes a URL.
 */
export function parseLabRequest(body: unknown, markets: MarketsFile): LabRequest {
  const input = (body ?? {}) as Record<string, unknown>
  const variant = input.variant as LabRequest['variant']
  if (!VARIANT_IDS.includes(variant)) throw new Error(`variant must be one of ${VARIANT_IDS.join(', ')}`)
  const page = (input.page ?? {}) as Record<string, unknown>
  const market = markets.markets[String(page.market)]
  if (!market) throw new Error(`unknown market ${String(page.market)}`)
  if (!market.locales.includes(String(page.locale))) throw new Error(`unknown locale ${String(page.locale)} for ${String(page.market)}`)
  if (!markets.journeys.includes(String(page.journey))) throw new Error(`unknown journey ${String(page.journey)}`)
  const startup = (input.startup ?? 'default') as StartupScenario
  if (!STARTUP_SCENARIOS.includes(startup)) throw new Error(`startup must be one of ${STARTUP_SCENARIOS.join(', ')}`)
  const cpu = Number(input.cpu ?? 1)
  if (!(CPU_RATES as readonly number[]).includes(cpu)) throw new Error(`cpu must be one of ${CPU_RATES.join(', ')}`)
  const session = (input.session ?? {}) as Record<string, unknown>
  const latency = session.latency as LabRequest['session']['latency']
  return {
    variant,
    page: { market: String(page.market), locale: String(page.locale), journey: String(page.journey) },
    startup,
    cpu,
    session: {
      profile: typeof session.profile === 'string' ? session.profile : 'none',
      cache: session.cache === 'warm' ? 'warm' : 'cold',
      ...(latency && typeof latency === 'object' ? { latency } : {}),
      ...(typeof session.downloadKbps === 'number' ? { downloadKbps: session.downloadKbps } : {}),
      // The edge clamps it, as it clamps the rest.
      ...(typeof session.flagsWaitMs === 'number' ? { flagsWaitMs: session.flagsWaitMs } : {}),
    },
  }
}

/** Only pages on this machine may drive the lab: the showcase on localhost, over HTTP or HTTPS, on any port. */
export const allowedOrigin = (origin: string | undefined): boolean => origin !== undefined && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
