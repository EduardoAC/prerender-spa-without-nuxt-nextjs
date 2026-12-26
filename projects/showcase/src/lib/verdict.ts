// What a run means for the customer, in sentences: per framework, which checkout
// showed the payment form first, which one let the customer pay first, how long
// each form sat on screen before it worked, and what the first byte cost. The
// race and the costs page show it above their numbers, so a visitor can read the
// trade-off without decoding a table.
import type { StartupScenario } from '../contract/startup'
import { parseResultKey, type VariantSummary } from './stats'
import { type Framework, type Strategy, variantById } from './variants'

export interface VerdictRow {
  /** The result row's key, such as `vue-ssg@concurrent`. */
  key: string
  variant: string
  strategy: Strategy
  label: string
  ttfb: number | null
  fcp: number | null
  lcp: number | null
  ready: number | null
  /** How long the form was on screen before it worked (median LCP → Ready). */
  gap: number | null
  /** P90 − median, per metric: the run's own spread, to tell a real difference from noise. */
  spread: { ttfb: number; lcp: number; ready: number }
}

export interface FrameworkVerdict {
  framework: Framework
  rows: VerdictRow[]
  sentences: string[]
}

export interface RunVerdict {
  frameworks: FrameworkVerdict[]
  /** What to keep in mind when reading them: raced runs, opt-in chains, missing paints. */
  notes: string[]
}

const STRATEGY_ORDER: Strategy[] = ['spa', 'ssg', 'ssr']
const ms = (value: number) => `${Math.round(value)} ms`
const spreadOf = (timing: { median: number | null; p90: number | null }) => (timing.median !== null && timing.p90 !== null ? Math.max(0, timing.p90 - timing.median) : 0)

/**
 * The row a variant is judged on: its own entry (not an SSG project's SPA fallback),
 * runs loaded alone before raced ones, and the start-up chain as shipped before an
 * opt-in scenario. The same preference as the costs page.
 */
function pickRows(summaries: VariantSummary[]): VariantSummary[] {
  const rank = (key: string) => {
    const { order, startup } = parseResultKey(key)
    return (order === 'concurrent' ? 2 : 0) + (startup === 'default' ? 0 : 1)
  }
  const best = new Map<string, VariantSummary>()
  for (const summary of summaries) {
    const { variant, spaEntry } = parseResultKey(summary.variant)
    if (spaEntry || summary.runs - summary.failed <= 0) continue
    const current = best.get(variant)
    if (!current || rank(summary.variant) < rank(current.variant)) best.set(variant, summary)
  }
  return [...best.values()]
}

function toRow(summary: VariantSummary): VerdictRow {
  const { variant } = parseResultKey(summary.variant)
  const info = variantById(variant)
  return {
    key: summary.variant,
    variant,
    strategy: info.strategy,
    label: info.label,
    ttfb: summary.timings.ttfb.median,
    fcp: summary.timings.fcp.median,
    lcp: summary.timings.lcp.median,
    ready: summary.timings.ready.median,
    gap: summary.visibleToUsableMs,
    spread: { ttfb: spreadOf(summary.timings.ttfb), lcp: spreadOf(summary.timings.lcp), ready: spreadOf(summary.timings.ready) },
  }
}

/** `other` against `base` on one metric, in words: "556 ms sooner", "48 ms later", or "at about the same time" within the runs' spread. */
function versus(other: VerdictRow, base: VerdictRow, metric: 'lcp' | 'ready'): string | null {
  const a = other[metric]
  const b = base[metric]
  if (a === null || b === null) return null
  const difference = a - b
  if (Math.abs(difference) <= Math.max(other.spread[metric], base.spread[metric])) return 'at about the same time'
  return difference < 0 ? `${ms(-difference)} sooner` : `${ms(difference)} later`
}

/** "A, B and C". */
const list = (items: string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)

/** The order the rows reach a moment, first to last, with how far behind the first each one is. */
function ranking(rows: VerdictRow[], metric: 'lcp' | 'ready'): string | null {
  const reached = rows.filter((row) => row[metric] !== null).sort((a, b) => a[metric]! - b[metric]!)
  const first = reached[0]
  if (!first) return null
  const rest = reached.slice(1).map((row) => `${row.label} ${ms(row[metric]! - first[metric]!)} later`)
  const moment = metric === 'lcp' ? 'shows the payment form first' : 'lets the customer pay first'
  return `${first.label} ${moment}, at ${ms(first[metric]!)}${rest.length ? `; ${list(rest)}` : ''}.`
}

function frameworkSentences(rows: VerdictRow[]): string[] {
  const sentences: string[] = []
  const seen = ranking(rows, 'lcp')
  const usable = ranking(rows, 'ready')
  if (seen) sentences.push(seen)
  if (usable) sentences.push(usable)

  // The trade, against the SPA: what each other strategy buys in paint, and what it costs in readiness.
  const spa = rows.find((row) => row.strategy === 'spa')
  if (spa) {
    for (const row of rows.filter((candidate) => candidate !== spa)) {
      const paint = versus(row, spa, 'lcp')
      const pay = versus(row, spa, 'ready')
      if (paint && pay) sentences.push(`Against the ${spa.label}, the ${row.label} shows the form ${paint}, and Pay works ${pay}.`)
      else if (pay) sentences.push(`Against the ${spa.label}, Pay works ${pay} in the ${row.label}.`)
    }
  }

  // The wait the customer can see: a form on screen that doesn't work yet.
  const waiting = rows.filter((row) => row.gap !== null && row.gap > Math.max(row.spread.lcp, row.spread.ready))
  if (waiting.length) {
    sentences.push(`On screen but not usable yet: ${list(waiting.map((row) => `the ${row.label} for ${ms(row.gap!)}`))}.`)
  }
  if (spa && !waiting.includes(spa) && spa.lcp !== null) {
    const placeholder = spa.fcp !== null && spa.lcp - spa.fcp > spa.spread.lcp ? `, after a placeholder from ${ms(spa.fcp)}` : ''
    sentences.push(`The ${spa.label} shows its form only once it works${placeholder}: until then the customer waits for every start-up step.`)
  }

  // The first byte: what a server on every visit costs before anything else can happen.
  const servers = rows.filter((row) => row.strategy === 'ssr' && row.ttfb !== null)
  const statics = rows.filter((row) => row.strategy !== 'ssr' && row.ttfb !== null)
  if (servers.length && statics.length) {
    const fastest = Math.min(...statics.map((row) => row.ttfb!))
    for (const server of servers) {
      if (server.ttfb! - fastest > Math.max(server.spread.ttfb, 1)) {
        sentences.push(`The ${server.label}'s first byte arrives at ${ms(server.ttfb!)}, built by a server for this visit, against ${ms(fastest)} for a static page from the CDN edge.`)
      }
    }
  }
  return sentences
}

/** The run's verdict, per framework; null when nothing has been measured. */
export function runVerdict(summaries: VariantSummary[]): RunVerdict | null {
  const picked = pickRows(summaries)
  if (!picked.length) return null
  const rows = picked.map(toRow)
  const frameworks = (['vue', 'react'] as const).flatMap((framework): FrameworkVerdict[] => {
    const own = rows.filter((row) => variantById(row.variant).framework === framework).sort((a, b) => STRATEGY_ORDER.indexOf(a.strategy) - STRATEGY_ORDER.indexOf(b.strategy))
    return own.length ? [{ framework, rows: own, sentences: frameworkSentences(own) }] : []
  })

  const notes: string[] = []
  if (picked.some((summary) => parseResultKey(summary.variant).order === 'concurrent')) {
    notes.push('Raced: these checkouts loaded together and shared your CPU and network, so each one is slower than it would be alone, the heaviest most. For numbers loaded alone, select one variant, or measure on the costs page.')
  }
  const scenarios = [...new Set(picked.map((summary) => parseResultKey(summary.variant).startup).filter((startup): startup is Exclude<StartupScenario, 'default'> => startup !== 'default'))]
  if (scenarios.length) notes.push(`The SPA and SSG rows ran the ${list(scenarios)} start-up chain; the SSR checkouts don't have one to change.`)
  const unpainted = rows.filter((row) => row.lcp === null)
  if (unpainted.length) {
    notes.push(`${list(unpainted.map((row) => row.label))} reported no LCP: the browser didn't paint ${unpainted.length === 1 ? 'its frame' : 'their frames'}, off screen or in a hidden tab, and some embedded browser panes never report it. In Chrome, keep the tab visible, select one framework so every frame is on screen, and run again.`)
  }
  return { frameworks, notes }
}
