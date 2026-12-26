/**
 * Ready and metrics collector (PLAN.md §0.5). The same small file ships in
 * every variant, so every bar in the showcase is measured the same way.
 *
 * - Ready is reported once, when the default method's form is mounted with
 *   live data and handlers attached.
 * - LCP is finalised at Ready + 500 ms (or on `visibilitychange`), then one
 *   `prerender-pay:metrics` message goes to the host, with TBT and CLS so far.
 * - Only then is the `web-vitals` library loaded, so it never counts in the
 *   metrics it reports: INP (once the customer interacts) and CLS (as it
 *   grows) follow in `prerender-pay:vitals` messages.
 * - Next to its `prerender-pay:{stage}` marks, the page gets the plain names
 *   of the serial start-up steps (`config`, `session`, `catalog`, `ready`),
 *   at the same times, for any tool that reads them.
 * - Side-effect guard: without `window` (build-time prerender, server render)
 *   the collector is a no-op, so a prerender never counts as a visit.
 *
 * Canonical in `contract/`, kept in sync by `scripts/check-sync.ts`.
 */

export type ResourceType = 'document' | 'script' | 'css' | 'fetch' | 'font' | 'img' | 'other'

export type ByType = Record<ResourceType, number>

export interface MetricsPayload {
  ttfb: number
  fcp: number | null
  lcp: number | null
  ready: number
  readyFromHostStart: number | null
  requests: { total: number; byType: ByType }
  transferBytes: { total: number; byType: ByType }
  decodedBytes: { total: number; byType: ByType }
  htmlBytes: number
  jsFiles: number
  jsBytes: number
  serverTimingMs?: number
  /**
   * Total Blocking Time from FCP to Ready: the part over 50 ms of every long
   * task. A lab metric, meaningful when the CPU is throttled. null when the
   * browser reports no long tasks or no FCP.
   */
  tbt?: number | null
  /** Cumulative Layout Shift up to the metrics message (largest session window). null when unsupported. */
  cls?: number | null
  /**
   * The start-up chain: every `prerender-pay:{stage}` performance mark the
   * page made, as ms since navigation start, keyed by stage (`handshake:start`,
   * `live-data:end`, …). Each variant marks the stages it has.
   */
  stages?: Record<string, number>
}

/** The prefix of the start-up chain's performance marks. */
export const STAGE_MARK_PREFIX = 'prerender-pay:'

/**
 * The plain names of the serial start-up steps, marked at the same time as the
 * stage each one ends: the settings that configure the checkout, the live
 * session (player and eligibility), the catalogue of payment methods, and
 * Ready. A variant gets the ones it has: a server-rendered page fetches its
 * session and catalogue on the server, so it marks `config` and `ready` only.
 */
export const PLAIN_MARKS: Readonly<Record<string, string>> = {
  'handshake:end': 'config',
  'live-data:end': 'session',
  'payments:resolved': 'catalog',
  ready: 'ready',
}

/** The first time each stage was marked, ms since navigation start. Exported for tests. */
export function collectStages(marks: ReadonlyArray<{ name: string; startTime: number }>): Record<string, number> {
  const stages: Record<string, number> = {}
  for (const mark of marks) {
    if (!mark.name.startsWith(STAGE_MARK_PREFIX)) continue
    const stage = mark.name.slice(STAGE_MARK_PREFIX.length)
    if (!(stage in stages)) stages[stage] = round(mark.startTime)
  }
  return stages
}

export interface PageRef {
  market: string
  locale: string
  journey: string
}

export type Entry = 'spa' | 'ssg' | 'ssr'

export interface MetricsMessage {
  type: 'prerender-pay:metrics'
  variant: string
  /** Which entry produced the page: an SSG project can also serve its SPA fallback. */
  entry?: Entry
  runId: string | null
  page: PageRef
  metrics: MetricsPayload
}

export interface CollectorOptions {
  variant: string
  entry?: Entry
  page: PageRef
  /** Defaults to the `run` query parameter the showcase adds. */
  runId?: string | null
  /** Delay between Ready and finalising LCP. */
  settleMs?: number
  /** Called with every message, as well as posting it to the host. */
  onMessage?: (message: object) => void
}

export interface MetricsCollector {
  /** Record the host start time once the handshake has delivered it. */
  setHostStartTime(epochMs: number): void
  /** Report Ready. Only the first call counts. */
  markReady(): void
  readonly readyCount: number
}

const emptyByType = (): ByType => ({ document: 0, script: 0, css: 0, fetch: 0, font: 0, img: 0, other: 0 })

export function classifyResource(entry: { name: string; initiatorType: string }): ResourceType {
  const path = entry.name.split('?')[0]!.toLowerCase()
  if (entry.initiatorType === 'navigation' || entry.initiatorType === 'iframe') return 'document'
  if (entry.initiatorType === 'fetch' || entry.initiatorType === 'xmlhttprequest' || entry.initiatorType === 'beacon') {
    return 'fetch'
  }
  if (/\.(m?js)$/.test(path)) return 'script'
  if (/\.css$/.test(path)) return 'css'
  if (/\.(woff2?|ttf|otf)$/.test(path)) return 'font'
  if (/\.(png|jpe?g|gif|svg|webp|avif|ico)$/.test(path)) return 'img'
  if (entry.initiatorType === 'script') return 'script'
  if (entry.initiatorType === 'img') return 'img'
  return 'other'
}

/** Build the metrics payload from the Performance API. Exported for tests. */
export function snapshotMetrics(readyAt: number, hostStartTime: number | null, lcp: number | null): MetricsPayload {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
  const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0]
  const requests = emptyByType()
  const transfer = emptyByType()
  const decoded = emptyByType()
  const entries: Array<{ type: ResourceType; transferSize: number; decodedBodySize: number }> = []
  if (nav) entries.push({ type: 'document', transferSize: nav.transferSize, decodedBodySize: nav.decodedBodySize })
  for (const entry of resources) {
    entries.push({ type: classifyResource(entry), transferSize: entry.transferSize, decodedBodySize: entry.decodedBodySize })
  }
  let jsFiles = 0
  let jsBytes = 0
  for (const entry of entries) {
    requests[entry.type] += 1
    transfer[entry.type] += entry.transferSize
    decoded[entry.type] += entry.decodedBodySize
    if (entry.type === 'script') {
      jsFiles += 1
      jsBytes += entry.decodedBodySize
    }
  }
  const sum = (byType: ByType) => Object.values(byType).reduce((a, b) => a + b, 0)
  const render = nav?.serverTiming?.find((timing) => timing.name === 'render')
  const payload: MetricsPayload = {
    ttfb: round(nav?.responseStart ?? 0),
    fcp: fcpEntry ? round(fcpEntry.startTime) : null,
    lcp: lcp === null ? null : round(lcp),
    ready: round(readyAt),
    readyFromHostStart: hostStartTime === null ? null : round(performance.timeOrigin + readyAt - hostStartTime),
    requests: { total: sum(requests), byType: requests },
    transferBytes: { total: sum(transfer), byType: transfer },
    decodedBytes: { total: sum(decoded), byType: decoded },
    htmlBytes: nav?.decodedBodySize ?? 0,
    jsFiles,
    jsBytes,
  }
  if (render) payload.serverTimingMs = round(render.duration)
  const stages = collectStages(performance.getEntriesByType('mark'))
  if (Object.keys(stages).length) payload.stages = stages
  return payload
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * Total Blocking Time between FCP and Ready, Lighthouse's way: of every long
 * task, the part after FCP (and before Ready) over 50 ms. Exported for tests.
 */
export function totalBlockingTime(tasks: ReadonlyArray<{ startTime: number; duration: number }>, fcp: number | null, readyAt: number): number | null {
  if (fcp === null) return null
  let total = 0
  for (const task of tasks) {
    const start = Math.max(task.startTime, fcp)
    const end = Math.min(task.startTime + task.duration, readyAt)
    if (end - start > 50) total += end - start - 50
  }
  return round(total)
}

/**
 * Cumulative Layout Shift: the largest session window of shifts not caused by
 * input (shifts less than 1 s apart, a window at most 5 s long). Exported for tests.
 */
export function cumulativeLayoutShift(shifts: ReadonlyArray<{ startTime: number; value: number; hadRecentInput: boolean }>): number {
  let largest = 0
  let current = 0
  let first = 0
  let last = 0
  for (const shift of shifts) {
    if (shift.hadRecentInput) continue
    if (current > 0 && shift.startTime - last < 1000 && shift.startTime - first < 5000) {
      current += shift.value
    } else {
      current = shift.value
      first = shift.startTime
    }
    last = shift.startTime
    largest = Math.max(largest, current)
  }
  return Math.round(largest * 1000) / 1000
}

/** Sent after the metrics, whenever INP or CLS changes. Matched to its run by `runId`. */
export interface VitalsMessage {
  type: 'prerender-pay:vitals'
  variant: string
  entry?: Entry
  runId: string | null
  /** Interaction to Next Paint, ms. null until the customer interacts. */
  inp: number | null
  cls: number | null
}

/** Observe one entry type, buffered. `stop` reads what's still queued, then disconnects. null where unsupported. */
function observe(type: string, onEntries: (entries: PerformanceEntryList) => void): { stop(): void } | null {
  try {
    if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return null
    const observer = new PerformanceObserver((list) => onEntries(list.getEntries()))
    observer.observe({ type, buffered: true })
    return {
      stop() {
        onEntries(observer.takeRecords())
        observer.disconnect()
      },
    }
  } catch {
    return null
  }
}

const noopCollector: MetricsCollector = {
  setHostStartTime() {},
  markReady() {},
  readyCount: 0,
}

export function createMetricsCollector(options: CollectorOptions): MetricsCollector {
  // Side-effect guard: never measure during a build or a server render.
  if (typeof window === 'undefined' || typeof performance === 'undefined') return noopCollector

  const runId = options.runId ?? new URLSearchParams(window.location.search).get('run')
  const settleMs = options.settleMs ?? 500
  let hostStartTime: number | null = null
  let readyAt: number | null = null
  let readyCount = 0
  let lcp: number | null = null
  let sent = false

  const send = (message: object) => {
    options.onMessage?.(message)
    if (window.parent !== window) window.parent.postMessage(message, '*')
    // Exposed for the Playwright measurement runner, which loads pages top-level.
    ;(window as unknown as { __prerenderPayMessages?: object[] }).__prerenderPayMessages ??= []
    ;(window as unknown as { __prerenderPayMessages: object[] }).__prerenderPayMessages.push(message)
  }

  let observer: PerformanceObserver | null = null
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const candidate = entry as PerformanceEntry & { renderTime?: number }
        lcp = candidate.renderTime || candidate.startTime
      }
    })
    observer.observe({ type: 'largest-contentful-paint', buffered: true })
  } catch {
    observer = null // LCP is not supported in this browser.
  }

  const longTasks: Array<{ startTime: number; duration: number }> = []
  const longTaskObserver = observe('longtask', (entries) => {
    for (const entry of entries) longTasks.push({ startTime: entry.startTime, duration: entry.duration })
  })
  const shifts: Array<{ startTime: number; value: number; hadRecentInput: boolean }> = []
  const shiftObserver = observe('layout-shift', (entries) => {
    for (const entry of entries) {
      const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean }
      shifts.push({ startTime: shift.startTime, value: shift.value, hadRecentInput: shift.hadRecentInput })
    }
  })
  // The plain step names, at the time of the stage each one ends (first time only).
  const plainMarked = new Set<string>()
  const markObserver = observe('mark', (entries) => {
    for (const entry of entries) {
      if (!entry.name.startsWith(STAGE_MARK_PREFIX)) continue
      const plain = PLAIN_MARKS[entry.name.slice(STAGE_MARK_PREFIX.length)]
      if (!plain || plainMarked.has(plain)) continue
      plainMarked.add(plain)
      performance.mark(plain, { startTime: entry.startTime })
    }
  })

  // After the metrics are sent: web-vitals, for INP and CLS as they change.
  const watchVitals = (cls: number | null) => {
    let inp: number | null = null
    let latestCls = cls
    const report = () => send({ type: 'prerender-pay:vitals', variant: options.variant, entry: options.entry, runId, inp, cls: latestCls } satisfies VitalsMessage)
    import('web-vitals').then(
      ({ onINP, onCLS }) => {
        onINP((metric) => ((inp = round(metric.value)), report()), { reportAllChanges: true })
        onCLS((metric) => ((latestCls = Math.round(metric.value * 1000) / 1000), report()), { reportAllChanges: true })
      },
      () => {}, // the library didn't load: the metrics message stands on its own
    )
  }

  const finalise = () => {
    if (sent || readyAt === null) return
    sent = true
    if (observer) {
      for (const entry of observer.takeRecords()) {
        const candidate = entry as PerformanceEntry & { renderTime?: number }
        lcp = candidate.renderTime || candidate.startTime
      }
      observer.disconnect()
    }
    for (const other of [longTaskObserver, shiftObserver, markObserver]) other?.stop()
    const metrics = snapshotMetrics(readyAt, hostStartTime, lcp)
    metrics.tbt = longTaskObserver ? totalBlockingTime(longTasks, metrics.fcp, readyAt) : null
    metrics.cls = shiftObserver ? cumulativeLayoutShift(shifts) : null
    const message: MetricsMessage = {
      type: 'prerender-pay:metrics',
      variant: options.variant,
      entry: options.entry,
      runId,
      page: options.page,
      metrics,
    }
    send(message)
    watchVitals(metrics.cls)
  }

  return {
    setHostStartTime(epochMs: number) {
      hostStartTime = epochMs
    },
    markReady() {
      readyCount += 1
      if (readyAt !== null) return
      readyAt = performance.now()
      send({ type: 'prerender-pay:ready', variant: options.variant, entry: options.entry })
      setTimeout(finalise, settleMs)
      document.addEventListener('visibilitychange', finalise, { once: true })
    },
    get readyCount() {
      return readyCount
    },
  }
}
