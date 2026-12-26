// The "what it costs" panel: every option is valid and none is free. Driven by
// the measured summaries and the build reports where there are numbers.
import type { BuildReport } from './edge'
import type { VariantSummary } from './stats'
import type { Strategy } from './variants'

export interface CostLine {
  label: string
  value: string
}

export interface StrategyCost {
  strategy: Strategy
  title: string
  verdict: string
  lines: CostLine[]
  fits: string
}

const ms = (value: number | null | undefined) => (value === null || value === undefined ? '—' : `${Math.round(value)} ms`)
const kb = (bytes: number | null | undefined) => (bytes === null || bytes === undefined ? '—' : `${Math.round(bytes / 1024)} KB`)
const join = (values: string[]) => (values.length ? values.join(' · ') : '—')

/** `summaries` and `reports` are keyed by variant id; only the strategy's variants are read. */
export function strategyCosts(summaries: Record<string, VariantSummary>, reports: Record<string, BuildReport | null>, variantsByStrategy: Record<Strategy, string[]>): StrategyCost[] {
  const pick = (strategy: Strategy) => variantsByStrategy[strategy].filter((id) => summaries[id]?.runs)
  const each = (strategy: Strategy, read: (id: string) => string) => join(pick(strategy).map((id) => `${id.split('-')[0]}: ${read(id)}`))
  const eachReport = (strategy: Strategy, read: (report: BuildReport) => string) =>
    join(variantsByStrategy[strategy].flatMap((id) => (reports[id] ? [`${id.split('-')[0]}: ${read(reports[id]!)}`] : [])))

  return [
    {
      strategy: 'spa',
      title: 'SPA',
      verdict: 'Zero extra infrastructure. The customer pays: device CPU and every serial wait before the form appears; a skeleton holds its place meanwhile.',
      lines: [
        { label: 'LCP (median)', value: each('spa', (id) => ms(summaries[id]!.timings.lcp.median)) },
        { label: 'Ready (median)', value: each('spa', (id) => ms(summaries[id]!.timings.ready.median)) },
        { label: 'TTFB (median): the HTML from the CDN edge', value: each('spa', (id) => ms(summaries[id]!.timings.ttfb.median)) },
        { label: 'Requests (median)', value: each('spa', (id) => String(summaries[id]!.requests.total ?? '—')) },
        { label: 'Infrastructure', value: 'A CDN' },
      ],
      fits: 'Content that only the runtime can know, and teams that ship markets weekly.',
    },
    {
      strategy: 'ssg',
      title: 'SSG wrapper',
      verdict: 'Visible from the first response. You pay at build time, in files, and in the handoff from stand-ins to live data.',
      lines: [
        { label: 'LCP → Ready gap (median)', value: each('ssg', (id) => ms(summaries[id]!.visibleToUsableMs)) },
        { label: 'TTFB (median): the HTML from the CDN edge', value: each('ssg', (id) => ms(summaries[id]!.timings.ttfb.median)) },
        { label: 'Pages generated', value: eachReport('ssg', (report) => String(report.pages)) },
        { label: 'Build time', value: eachReport('ssg', (report) => ms(report.buildMs)) },
        { label: 'Output size', value: eachReport('ssg', (report) => kb(report.distBytes)) },
        { label: 'Engineering', value: 'Stand-ins, stubs, eager imports, the client upgrade and its handoff bugs' },
      ],
      fits: 'Content that is predictable per market × locale × journey, served from the CDN you already have.',
    },
    {
      strategy: 'ssr',
      title: 'SSR',
      verdict: 'Visible from the first response with live data. You pay with a server on every request, and with hydration.',
      lines: [
        { label: 'Server time per request (median)', value: each('ssr', (id) => ms(summaries[id]!.serverTimingMs)) },
        { label: 'TTFB (median): the origin round trip, the API calls and the render', value: each('ssr', (id) => ms(summaries[id]!.timings.ttfb.median)) },
        { label: 'LCP → Ready gap (median)', value: each('ssr', (id) => ms(summaries[id]!.visibleToUsableMs)) },
        { label: 'Infrastructure', value: 'A server per request: capacity, cold starts, monitoring' },
        { label: 'Engineering', value: 'A framework migration (Nuxt or Next.js)' },
      ],
      fits: 'Pages that depend on the request: the session, personalisation, content you can’t enumerate.',
    },
  ]
}

/** One variant's runs as the cost panel reads them: its result row's key, its run count, and the networks they ran on. */
export interface CostSourceRow {
  key: string
  runs: number
  networks: string[]
}

/** What the cost panel's numbers come from, in a sentence; null when nothing has been measured. */
export function describeCostSource(rows: CostSourceRow[]): string | null {
  const measured = rows.filter((row) => row.runs > 0)
  if (measured.length === 0) return null
  const counts = [...new Set(measured.map((row) => row.runs))].sort((a, b) => a - b)
  const runs = counts.length === 1 ? `${counts[0]} run${counts[0] === 1 ? '' : 's'}` : `${counts[0]} to ${counts.at(-1)} runs`
  const raced = measured.filter((row) => row.key.endsWith('@concurrent')).length
  const how = raced === 0 ? 'loaded alone' : raced === measured.length ? 'from the race, loaded together, so slower than each would be alone' : 'some loaded alone, some from the race'
  // The run's network label, as the export has it: `none` means nothing was added.
  const networks = [...new Set(measured.flatMap((row) => row.networks))].map((label) => label.replace(/^none\b/, 'no added latency'))
  const where = networks.length === 1 ? `Network: ${networks[0]}.` : 'Network: more than one, so the medians mix them.'
  return `From ${runs} of ${measured.length === 1 ? 'one checkout' : `each of ${measured.length} checkouts`}, ${how}. ${where}`
}
