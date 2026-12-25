// What changed between two `pnpm run measure` runs: the pure part of
// scripts/compare.ts, so it can be tested.
import type { VariantSummary } from '../src/lib/stats.ts'

export interface ResultsFile {
  settings: { date: string; runs: number; cpu: number; network: string; profile: string; cache: string; startup?: string; flagsWaitMs?: number | null; pages: unknown[]; variants?: string[] }
  summaries: VariantSummary[]
}

interface Compared {
  label: string
  unit: string
  read: (summary: VariantSummary) => number | null
  /** The run-to-run spread (P90 − median), for timings: a smaller change is within noise. */
  spread?: (summary: VariantSummary) => number | null
}

const timing = (name: 'lcp' | 'ready' | 'ttfb'): Pick<Compared, 'read' | 'spread'> => ({
  read: (s) => s.timings[name].median,
  spread: (s) => {
    const { median, p90 } = s.timings[name]
    return median === null || p90 === null ? null : p90 - median
  },
})

export const COMPARED: Compared[] = [
  { label: 'LCP (visible)', unit: 'ms', ...timing('lcp') },
  { label: 'Ready (usable)', unit: 'ms', ...timing('ready') },
  { label: 'TTFB', unit: 'ms', ...timing('ttfb') },
  { label: 'JS', unit: 'KB', read: (s) => s.transferKb.js },
  { label: 'Requests', unit: '', read: (s) => s.requests.total },
]

const SETTINGS = ['runs', 'cpu', 'network', 'profile', 'cache', 'pages'] as const

/** The settings that differ between two runs, as `name: before → after`. */
export function settingsDiffer(before: ResultsFile['settings'], after: ResultsFile['settings']): string[] {
  const show = (value: unknown) => (typeof value === 'object' ? `${(value as unknown[]).length} page(s)` : String(value))
  return SETTINGS.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])).map((key) => `${key}: ${show(before[key])} → ${show(after[key])}`)
}

/** Whole milliseconds; KB and counts to one decimal. */
const rounder = (metric: Compared) => (value: number) => (metric.unit === 'ms' ? Math.round(value) : Math.round(value * 10) / 10)

/** One cell: `before → after unit (Δ, Δ%)`, with ≈ when the change is inside either run's spread. */
export function cell(metric: Compared, before: VariantSummary | undefined, after: VariantSummary | undefined): string {
  const round = rounder(metric)
  const read = (summary: VariantSummary | undefined) => {
    const value = summary ? metric.read(summary) : null
    return value === null ? null : round(value)
  }
  const a = read(before)
  const b = read(after)
  if (a === null || b === null) return `${a ?? '—'} → ${b ?? '—'}`
  const unit = metric.unit ? ` ${metric.unit}` : ''
  if (a === b) return `${a}${unit} (no change)`
  const delta = round(b - a)
  const percent = a === 0 ? '' : `, ${delta >= 0 ? '+' : ''}${Math.round((delta / a) * 100)}%`
  const spreads = [before, after].map((s) => (s && metric.spread ? metric.spread(s) : null)).filter((v): v is number => v !== null)
  const noise = spreads.length > 0 && Math.abs(delta) <= Math.max(...spreads)
  return `${a} → ${b}${unit} (${delta >= 0 ? '+' : ''}${delta}${percent})${noise ? ' ≈' : ''}`
}

/** Runs from before the scenarios existed used the default chain. */
const scenario = (file: ResultsFile) => {
  const wait = file.settings.flagsWaitMs
  return `${file.settings.startup ?? 'default'}${typeof wait === 'number' ? ` (flags ${wait} ms)` : ''}`
}

export function compareResults(before: ResultsFile, after: ResultsFile): string {
  const byVariant = (file: ResultsFile) => new Map(file.summaries.map((s) => [s.variant, s]))
  const a = byVariant(before)
  const b = byVariant(after)
  const variants = [...new Set([...a.keys(), ...b.keys()])]
  const differ = settingsDiffer(before.settings, after.settings)
  const lines = [
    `# Compare ${before.settings.date} → ${after.settings.date}`,
    '',
    differ.length
      ? `**The runs differ in more than your change:** ${differ.join('; ')}. Compare like with like: only the change you made should differ.`
      : `Same settings in both runs: ${before.settings.runs} run(s) per variant × page, ${before.settings.pages.length} page(s), CPU ${before.settings.cpu}×, network ${before.settings.network}, profile ${before.settings.profile}, ${before.settings.cache} cache.`,
    '',
    ...(scenario(before) === scenario(after) ? [] : [`The start-up scenario changed: ${scenario(before)} → ${scenario(after)} (\`--startup\`, \`--flags-wait\`).`, '']),
    `Medians, before → after (change). **≈** marks a timing change no bigger than the runs' own spread (P90 − median): within noise.`,
    '',
    `| Variant | Runs | ${COMPARED.map((m) => m.label).join(' | ')} |`,
    `|---|---|${COMPARED.map(() => '---').join('|')}|`,
    ...variants.map((variant) => {
      const runs = `${a.get(variant)?.runs ?? '—'} → ${b.get(variant)?.runs ?? '—'}`
      return `| ${variant} | ${runs} | ${COMPARED.map((m) => cell(m, a.get(variant), b.get(variant))).join(' | ')} |`
    }),
    '',
  ]
  return lines.join('\n')
}
