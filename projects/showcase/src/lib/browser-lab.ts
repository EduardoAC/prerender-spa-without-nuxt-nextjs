// The lab in the visitor's browser, for the GitHub Pages build: the same run as
// the local lab (one variant at a time, CPU slowed down, the load filmed, the
// checkout's own metrics), done by the page itself. The CPU slowdown is the
// page taking a share of the main thread (cpu-slowdown.ts), and the filming is
// a recording of this tab cropped to the checkout (film.ts), when the visitor
// allows it. It needs the checkout on this page's origin, as on GitHub Pages.
import type { MetricsMessage } from '@/contract/metrics'
import { startCpuSlowdown } from './cpu-slowdown'
import { type Film, frameTimes } from './film'
import type { Host } from './host'
import type { LabRun } from './lab'
import { runId as makeRunId, withTimeout } from './runner'

const TIMEOUT_MS = 30_000
/** Keep filming this long after Ready, so the strip shows the settled page, as the local lab does. */
const SETTLE_MS = 400

export interface BrowserLabRequest {
  variant: string
  cpu: number
  host: Host
  frame: HTMLIFrameElement
  /** The checkout's URL for a run id: it must be on this page's origin. */
  url(runId: string): string
  film: Film | null
}

/** The browser and its version, for the strip's caption: "Chrome 159". */
export function browserName(userAgent: string = navigator.userAgent): string {
  // Edge's user agent names Chrome too, and Chrome's names Safari: check the most specific first.
  for (const [token, name] of [['Edg', 'Edge'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Version', 'Safari']] as const) {
    const match = new RegExp(`${token}/(\\d+)`).exec(userAgent)
    if (match) return `${name} ${match[1]}`
  }
  return 'your browser'
}

const blank = (frame: HTMLIFrameElement) =>
  new Promise<void>((resolve) => {
    frame.addEventListener('load', () => resolve(), { once: true })
    frame.src = 'about:blank'
  })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function browserLabRun({ variant, cpu, host, frame, url, film }: BrowserLabRequest): Promise<LabRun> {
  // A fresh blank page first, so the strip doesn't start on the previous checkout.
  await blank(frame)
  const id = makeRunId(variant, 1)
  const metrics = new Promise<MetricsMessage>((resolve) => host.start('lab', () => frame.contentWindow, id, { onMetrics: resolve }))
  const slowdown = startCpuSlowdown(cpu)
  film?.begin((ms) => slowdown.exempt(ms))
  frame.src = url(id)
  const message = await withTimeout(metrics, TIMEOUT_MS)
  await sleep(SETTLE_MS)
  slowdown.stop()
  // Same origin, so the checkout's clock can be read: its navigation start on this page's clock.
  const navigationStart = (frame.contentWindow?.performance.timeOrigin ?? performance.timeOrigin) - performance.timeOrigin
  const shots = film ? await film.end() : []
  return {
    variant,
    metrics: message?.metrics ?? null,
    frames: frameTimes(shots, navigationStart),
    cpu,
    chromium: browserName(),
    ...(message ? {} : { error: `${variant} didn't report its metrics within ${TIMEOUT_MS / 1000} s` }),
  }
}
