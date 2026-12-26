// Medians and P90s per variant, and the CSV export.
import type { ByType, MetricsMessage } from '../contract/metrics'
import type { StartupScenario } from '../contract/startup'

export type RunOrder = 'sequential' | 'concurrent'

export interface RunResult {
  variant: string
  run: number
  runId: string
  /** The edge's network profile and cache mode for this run. */
  profile: string
  cache: 'warm' | 'cold'
  hostDelayMs: number
  /** The start-up scenario the checkout was asked for (`?startup=`); absent means the default chain. */
  startup?: StartupScenario
  /** The entry that answered, as the checkout reports it: an SSG project can serve its SPA fallback. */
  entry?: 'spa' | 'ssg' | 'ssr'
  /**
   * How the run was loaded: alone (`sequential`, the default) or started at the
   * same time as the other variants (`concurrent`), sharing the CPU and the downlink.
   */
  order?: RunOrder
  /** null when the checkout never reported (timeout). */
  message: MetricsMessage | null
  /** The latest `prerender-pay:vitals` for this run: INP once the customer interacts, and CLS as it grows. */
  vitals?: { inp: number | null; cls: number | null }
}

/** CLS from the latest vitals message, else from the metrics message. */
const clsOf = (result: RunResult) => result.vitals?.cls ?? result.message?.metrics.cls ?? null

/** Nearest-rank percentile, so every reported value is one that was measured. */
export function percentile(values: number[], p: number): number | null {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const rank = Math.ceil((p / 100) * sorted.length)
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!
}

export const median = (values: number[]) => percentile(values, 50)
export const p90 = (values: number[]) => percentile(values, 90)

export const TIMINGS = ['ttfb', 'fcp', 'lcp', 'ready'] as const
export type Timing = (typeof TIMINGS)[number]

/** The table's columns: what a reader recognises, mapped from the collector's types. */
export const GROUPS = {
  html: ['document'],
  js: ['script'],
  css: ['css'],
  json: ['fetch'],
  other: ['font', 'img', 'other'],
} as const satisfies Record<string, Array<keyof ByType>>
export type Group = keyof typeof GROUPS

const sumGroup = (byType: ByType, group: Group) => GROUPS[group].reduce((sum, type) => sum + (byType[type] ?? 0), 0)

export interface VariantSummary {
  variant: string
  runs: number
  failed: number
  timings: Record<Timing, { median: number | null; p90: number | null }>
  /** Medians across runs. */
  requests: Record<Group | 'total', number | null>
  transferKb: Record<Group | 'total', number | null>
  serverTimingMs: number | null
  /** Median gap between the checkout being visible (LCP) and usable (Ready). */
  visibleToUsableMs: number | null
  /** The start-up chain: the median time each stage was reached, ms since navigation start. */
  stages: Record<string, number | null>
  /** Medians: TBT (FCP → Ready), INP (runs with an interaction only) and CLS. Absent in results saved before they were measured. */
  vitals?: { tbt: number | null; inp: number | null; cls: number | null }
}

/**
 * Runs are grouped by variant. An SSG project's SPA fallback is its own row
 * (`vue-ssg+spa`), and so is each opt-in start-up scenario (`vue-spa~serial`).
 * Runs started together with the other variants are never mixed with runs
 * loaded alone: they get their own row (`vue-spa@concurrent`).
 */
export const resultKey = (result: Pick<RunResult, 'variant' | 'entry' | 'startup' | 'order'>) => {
  const fallback = result.entry === 'spa' && result.variant.endsWith('-ssg') ? '+spa' : ''
  const scenario = result.startup && result.startup !== 'default' ? `~${result.startup}` : ''
  const together = result.order === 'concurrent' ? '@concurrent' : ''
  return `${result.variant}${fallback}${scenario}${together}`
}

/** The parts of a row key, for its label. */
export function parseResultKey(key: string): { variant: string; spaEntry: boolean; startup: StartupScenario; order: RunOrder } {
  const [base = '', together] = key.split('@')
  const [rest = '', startup] = base.split('~')
  const spaEntry = rest.endsWith('+spa')
  return {
    variant: spaEntry ? rest.slice(0, -4) : rest,
    spaEntry,
    startup: startup === 'serial' || startup === 'fixed' ? startup : 'default',
    order: together === 'concurrent' ? 'concurrent' : 'sequential',
  }
}

export function summarise(variant: string, results: RunResult[]): VariantSummary {
  const own = results.filter((result) => resultKey(result) === variant)
  const metrics = own.flatMap((result) => (result.message ? [result.message.metrics] : []))
  const pick = (read: (m: (typeof metrics)[number]) => number | null | undefined) => metrics.map(read).filter((v): v is number => typeof v === 'number')
  const timings = Object.fromEntries(TIMINGS.map((timing) => [timing, { median: median(pick((m) => m[timing])), p90: p90(pick((m) => m[timing])) }])) as VariantSummary['timings']
  const groups = [...(Object.keys(GROUPS) as Group[]), 'total'] as const
  const requests = Object.fromEntries(groups.map((g) => [g, median(pick((m) => (g === 'total' ? m.requests.total : sumGroup(m.requests.byType, g))))])) as VariantSummary['requests']
  const transferKb = Object.fromEntries(
    groups.map((g) => {
      const bytes = median(pick((m) => (g === 'total' ? m.transferBytes.total : sumGroup(m.transferBytes.byType, g))))
      return [g, bytes === null ? null : Math.round(bytes / 102.4) / 10]
    }),
  ) as VariantSummary['transferKb']
  return {
    variant,
    runs: own.length,
    failed: own.length - metrics.length,
    timings,
    requests,
    transferKb,
    serverTimingMs: median(pick((m) => m.serverTimingMs)),
    visibleToUsableMs: median(pick((m) => (m.lcp === null ? null : Math.max(0, m.ready - m.lcp)))),
    stages: Object.fromEntries([...new Set(metrics.flatMap((m) => Object.keys(m.stages ?? {})))].map((stage) => [stage, median(pick((m) => m.stages?.[stage]))])),
    vitals: {
      tbt: median(pick((m) => m.tbt)),
      inp: median(own.flatMap((result) => (typeof result.vitals?.inp === 'number' ? [result.vitals.inp] : []))),
      cls: median(own.flatMap((result) => (result.message && typeof clsOf(result) === 'number' ? [clsOf(result)!] : []))),
    },
  }
}

const CSV_COLUMNS = [
  'variant', 'entry', 'run', 'profile', 'cache', 'hostDelayMs', 'startup', 'order', 'market', 'locale', 'journey',
  'ttfb', 'fcp', 'lcp', 'ready', 'readyFromHostStart', 'serverTimingMs', 'tbt', 'inp', 'cls',
  'requests', 'requestsJs', 'transferBytes', 'transferBytesJs', 'htmlBytes', 'jsFiles', 'jsBytes',
] as const

const cell = (value: unknown, decimals = 1) => {
  if (value === null || value === undefined) return ''
  const text = typeof value === 'number' ? String(Math.round(value * 10 ** decimals) / 10 ** decimals) : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** One row per run, raw values, for a spreadsheet. */
export function toCsv(results: RunResult[]): string {
  const rows = results.map((result) => {
    const m = result.message?.metrics
    const page = result.message?.page
    const values: Record<(typeof CSV_COLUMNS)[number], unknown> = {
      variant: result.variant,
      entry: result.entry,
      run: result.run,
      profile: result.profile,
      cache: result.cache,
      hostDelayMs: result.hostDelayMs,
      startup: result.startup ?? 'default',
      order: result.order ?? 'sequential',
      market: page?.market,
      locale: page?.locale,
      journey: page?.journey,
      ttfb: m?.ttfb,
      fcp: m?.fcp,
      lcp: m?.lcp,
      ready: m?.ready,
      readyFromHostStart: m?.readyFromHostStart,
      serverTimingMs: m?.serverTimingMs,
      tbt: m?.tbt,
      inp: result.vitals?.inp,
      cls: clsOf(result),
      requests: m?.requests.total,
      requestsJs: m?.requests.byType.script,
      transferBytes: m?.transferBytes.total,
      transferBytesJs: m?.transferBytes.byType.script,
      htmlBytes: m?.htmlBytes,
      jsFiles: m?.jsFiles,
      jsBytes: m?.jsBytes,
    }
    // CLS is a small unitless score: three decimals. Timings and sizes keep one.
    return CSV_COLUMNS.map((column) => cell(values[column], column === 'cls' ? 3 : 1)).join(',')
  })
  return `${[CSV_COLUMNS.join(','), ...rows].join('\n')}\n`
}
