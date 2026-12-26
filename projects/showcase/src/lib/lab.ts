// The lab: a local helper (scripts/lab.ts, started by `pnpm start`) that loads
// a checkout in its own Chromium with the CPU slowed down, which a web page
// can't do, and films it. The showcase asks it for one variant at a time.
import type { MetricsMessage } from '@/contract/metrics'
import type { StartupScenario } from '@/contract/startup'
import type { EdgeSession } from '@/lib/edge'

export const LAB_ORIGIN = 'http://localhost:8090'
export const CPU_RATES = ['1', '2', '4', '6'] as const

/** One screencast frame: ms since the checkout's navigation started, and the picture. */
export interface LabFrame {
  t: number
  src: string
}

export interface LabRun {
  variant: string
  metrics: MetricsMessage['metrics'] | null
  frames: LabFrame[]
  /** How the in-browser lab filmed it: recorded from the screen, or drawn from the page's DOM. */
  filmedBy?: 'screen' | 'page'
  cpu: number
  chromium: string
  error?: string
}

export interface LabHealth {
  ok: boolean
  chromium: string | null
  error?: string
}

export async function labHealth(origin = LAB_ORIGIN): Promise<LabHealth | null> {
  try {
    const response = await fetch(new URL('/lab/health', origin))
    return response.ok ? ((await response.json()) as LabHealth) : null
  } catch {
    return null
  }
}

export async function labRun(request: { variant: string; page: { market: string; locale: string; journey: string }; startup?: StartupScenario; cpu: number; session: EdgeSession }, origin = LAB_ORIGIN): Promise<LabRun> {
  const response = await fetch(new URL('/lab/run', origin), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) })
  const body = (await response.json()) as LabRun | { error: string }
  if (!response.ok) throw new Error('error' in body ? body.error : `The lab answered ${response.status}`)
  return body as LabRun
}

/**
 * A filmstrip: one slot every `stepMs` from 0 to `untilMs`, each showing the
 * last frame painted by then (null before the first one).
 */
export function filmstrip(frames: LabFrame[], stepMs: number, untilMs: number): Array<{ t: number; frame: LabFrame | null }> {
  const sorted = [...frames].sort((a, b) => a.t - b.t)
  const slots: Array<{ t: number; frame: LabFrame | null }> = []
  let index = -1
  for (let t = 0; t <= untilMs + stepMs - 1; t += stepMs) {
    while (index + 1 < sorted.length && sorted[index + 1]!.t <= t) index += 1
    slots.push({ t, frame: index >= 0 ? sorted[index]! : null })
  }
  return slots
}

/** What a slot shows: still loading, the checkout visible (LCP), or usable (Ready). */
export function slotState(t: number, metrics: LabRun['metrics']): 'loading' | 'visible' | 'usable' {
  if (!metrics) return 'loading'
  if (t >= metrics.ready) return 'usable'
  if (metrics.lcp !== null && t >= metrics.lcp) return 'visible'
  return 'loading'
}
