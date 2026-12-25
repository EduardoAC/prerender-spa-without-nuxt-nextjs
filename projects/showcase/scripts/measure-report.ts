// The measurement runner's pure parts (options, page list, Markdown), kept
// apart from Playwright so they're unit-tested.
import { parseArgs } from 'node:util'
import { STARTUP_SCENARIOS, type StartupScenario } from '../src/contract/startup.ts'
import { stageLabel, stagesIn } from '../src/lib/stages.ts'
import type { VariantSummary } from '../src/lib/stats.ts'

export const VARIANT_IDS: string[] = ['vue-spa', 'vue-ssg', 'vue-ssr', 'react-spa', 'react-ssg', 'react-ssr']

/**
 * Chrome DevTools Protocol network conditions. `slow-4g` uses the figures
 * Lighthouse uses for its mobile run (150 ms RTT, 1.6 Mbps down, 750 kbps up).
 */
export const NETWORKS: Record<string, { latency: number; downloadThroughput: number; uploadThroughput: number } | null> = {
  none: null,
  'fast-4g': { latency: 40, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 },
  'slow-4g': { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
  // Slow 4G's bandwidth with no added latency: the edge's --profile adds the
  // latency per destination (CDN edge or origin), which a browser-side
  // latency can't tell apart.
  'slow-4g-bandwidth': { latency: 0, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
}

export const USAGE = `pnpm run measure [options]       (the demo must be running: pnpm start)

  --runs <n>          measured loads per variant × page (default 5)
  --cpu <rate>        CPU slowdown, 1 = none (default 4)
  --network <name>    ${Object.keys(NETWORKS).join(' | ')} (default slow-4g-bandwidth),
                      CDP throttling in the browser; only slow-4g-bandwidth leaves latency to --profile
  --profile <name>    the edge's latency per destination: none | low-latency | high-latency (default high-latency)
  --cache <mode>      cold: a fresh browser context per run (default) | warm: one primed context per page
  --pages <set>       markets: one deposit page per market (default) | all: every market × locale × journey
                      | a list like pl/pl-PL/deposit,br/pt-BR/withdrawal
  --startup <name>    the checkout's start-up chain: default | serial (remote flags, then config, awaited)
                      | fixed (the same calls, shortened); the SSR variants ignore it (default default)
  --flags-wait <ms>   make the flags service slow: its own wait, 0 to 10000 ms, instead of the usual 120;
                      only the serial and fixed chains call it
  --variants <list>   comma-separated (default: all six)
  --edge <url>        default http://localhost:8080
  --out <dir>         default results/ in this project`

export interface MeasureOptions {
  runs: number
  cpu: number
  network: string
  profile: string
  cache: 'cold' | 'warm'
  startup: StartupScenario
  /** The flags service's wait; null: as usual. */
  flagsWaitMs: number | null
  pages: string
  variants: string[]
  edge: string
  out?: string
  help: boolean
}

export interface PageRef {
  market: string
  locale: string
  journey: string
}

export interface MarketsFile {
  markets: Record<string, { locales: string[] }>
  journeys: string[]
}

/** The edge server's latency profiles (projects/edge, PROFILES). Projects talk over HTTP only, so the names are repeated here. */
export const PROFILE_NAMES = ['none', 'low-latency', 'high-latency']

export function parseOptions(argv: string[]): MeasureOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      runs: { type: 'string', default: '5' },
      cpu: { type: 'string', default: '4' },
      network: { type: 'string', default: 'slow-4g-bandwidth' },
      profile: { type: 'string', default: 'high-latency' },
      cache: { type: 'string', default: 'cold' },
      startup: { type: 'string', default: 'default' },
      'flags-wait': { type: 'string' },
      pages: { type: 'string', default: 'markets' },
      variants: { type: 'string', default: VARIANT_IDS.join(',') },
      edge: { type: 'string', default: 'http://localhost:8080' },
      out: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  })
  const options = {
    runs: Number(values.runs),
    cpu: Number(values.cpu),
    network: values.network,
    profile: values.profile,
    cache: values.cache as MeasureOptions['cache'],
    startup: values.startup as StartupScenario,
    flagsWaitMs: values['flags-wait'] === undefined ? null : Number(values['flags-wait']),
    pages: values.pages,
    variants: values.variants.split(',').map((v) => v.trim()).filter(Boolean),
    edge: values.edge,
    out: values.out,
    help: values.help,
  }
  if (!Number.isInteger(options.runs) || options.runs < 1) throw new Error('--runs must be a positive integer')
  if (!(options.cpu >= 1)) throw new Error('--cpu must be 1 or more')
  if (!(options.network in NETWORKS)) throw new Error(`--network must be one of ${Object.keys(NETWORKS).join(', ')}`)
  if (!PROFILE_NAMES.includes(options.profile)) throw new Error(`--profile must be one of ${PROFILE_NAMES.join(', ')}`)
  if (options.cache !== 'cold' && options.cache !== 'warm') throw new Error('--cache must be cold or warm')
  if (!STARTUP_SCENARIOS.includes(options.startup)) throw new Error(`--startup must be one of ${STARTUP_SCENARIOS.join(', ')}`)
  if (options.flagsWaitMs !== null && !(Number.isInteger(options.flagsWaitMs) && options.flagsWaitMs >= 0 && options.flagsWaitMs <= 10_000)) throw new Error('--flags-wait must be whole milliseconds from 0 to 10000')
  if (options.flagsWaitMs !== null && options.startup === 'default') throw new Error('--flags-wait needs --startup serial or fixed: the default chain never calls the flags service')
  const unknown = options.variants.filter((v) => !VARIANT_IDS.includes(v))
  if (unknown.length) throw new Error(`Unknown variants: ${unknown.join(', ')}`)
  return options
}

/** The pages to measure, from markets.json. */
export function pageList(set: string, markets: MarketsFile): PageRef[] {
  if (set === 'markets') return Object.entries(markets.markets).map(([market, config]) => ({ market, locale: config.locales[0] ?? '', journey: 'deposit' }))
  if (set === 'all') return Object.entries(markets.markets).flatMap(([market, config]) => config.locales.flatMap((locale) => markets.journeys.map((journey) => ({ market, locale, journey }))))
  return set.split(',').map((spec) => {
    const [market = '', locale = '', journey = ''] = spec.trim().split('/')
    if (!markets.markets[market]?.locales.includes(locale) || !markets.journeys.includes(journey)) throw new Error(`Not a page: ${spec} (use market/locale/journey)`)
    return { market, locale, journey }
  })
}

const ms = (value: number | null | undefined): string => (value === null || value === undefined ? '—' : String(Math.round(value)))
const pair = (t: { median: number | null; p90: number | null }): string => `${ms(t.median)} / ${ms(t.p90)}`
const kb = (value: number | null | undefined): string => (value === null || value === undefined ? '—' : String(Math.round(value)))

/** A Markdown report that's easy to paste into an issue, a slide or a chat. */
export interface Report {
  settings: { date: string; runs: number; cpu: number; network: string; profile: string; cache: string; startup?: string; flagsWaitMs?: number | null; pages: PageRef[] }
  environment: { chromium: string; node: string; platform: string }
  summaries: VariantSummary[]
  pageSummaries: Array<{ page: PageRef; byVariant: Record<string, VariantSummary> }>
  labels: Record<string, string>
}

export function toMarkdown({ settings, environment, summaries, pageSummaries, labels }: Report): string {
  const lines = [
    `# Checkout start-up: SPA vs SSG vs SSR (${settings.date})`,
    '',
    `${settings.runs} run(s) per variant × page, ${settings.pages.length} page(s). CPU ${settings.cpu}× slowdown, network \`${settings.network}\` (CDP), edge profile \`${settings.profile}\`, cache **${settings.cache}**${settings.startup && settings.startup !== 'default' ? `, start-up scenario \`${settings.startup}\`` : ''}${typeof settings.flagsWaitMs === 'number' ? `, flags service wait ${settings.flagsWaitMs} ms` : ''}. Chromium ${environment.chromium}, Node ${environment.node}, ${environment.platform}.`,
    '',
    'Times are in ms since navigation start, median / P90. "LCP → Ready" is the gap between visible and usable.',
    '',
    '| Variant | Runs | TTFB | FCP | LCP | Ready | LCP → Ready | SSR server | JS KB | Requests |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...summaries.map((s) => `| ${labels[s.variant] ?? s.variant} | ${s.runs - s.failed}/${s.runs} | ${pair(s.timings.ttfb)} | ${pair(s.timings.fcp)} | ${pair(s.timings.lcp)} | ${pair(s.timings.ready)} | ${ms(s.visibleToUsableMs)} | ${ms(s.serverTimingMs)} | ${kb(s.transferKb.js)} | ${s.requests.total ?? '—'} |`),
  ]
  const stages = stagesIn(summaries)
  if (stages.length) {
    lines.push(
      '',
      '## The start-up chain: when each stage was reached (median ms since navigation)',
      '',
      'Each variant marks the stages it has; a dash means it has no such stage. The gaps show where each one waits.',
      '',
      `| Stage | ${summaries.map((s) => labels[s.variant] ?? s.variant).join(' | ')} |`,
      `|---|${summaries.map(() => '---').join('|')}|`,
      `| TTFB (first byte) | ${summaries.map((s) => ms(s.timings.ttfb.median)).join(' | ')} |`,
      ...stages.map((stage) => `| ${stageLabel(stage)} | ${summaries.map((s) => ms(s.stages?.[stage] ?? null)).join(' | ')} |`),
      `| LCP (visible) | ${summaries.map((s) => ms(s.timings.lcp.median)).join(' | ')} |`,
    )
  }
  if (pageSummaries.length > 1) {
    const variants = summaries.map((s) => s.variant)
    lines.push('', '## Per page: LCP / Ready (median)', '', `| Page | ${variants.map((v) => labels[v] ?? v).join(' | ')} |`, `|---|${variants.map(() => '---').join('|')}|`)
    for (const { page, byVariant } of pageSummaries) {
      lines.push(`| ${page.market}/${page.locale}/${page.journey} | ${variants.map((v) => { const s = byVariant[v]; return s ? `${ms(s.timings.lcp.median)} / ${ms(s.timings.ready.median)}` : '—' }).join(' | ')} |`)
    }
  }
  lines.push('', 'Measured with `projects/showcase/scripts/measure.ts` from [prerender-spa-without-nuxt-nextjs](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).', '')
  return lines.join('\n')
}
