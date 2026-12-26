// One load as a timeline from 0 ms to Ready: the serial start-up steps as
// segments, and markers for TTFB, LCP and Ready. Positions are grid lines of a
// fixed number of columns, so the bar is laid out with Panda's Grid and token
// props only, never computed CSS.
import { PLAIN_MARKS } from '../contract/metrics'

/** The bar's resolution: one column is 0.5% of the scale. */
export const TIMELINE_COLUMNS = 200

export interface TimelineInput {
  ttfb: number | null | undefined
  lcp: number | null | undefined
  ready: number | null | undefined
  /** Stage marks, ms since navigation start (`handshake:end`, `live-data:end`, …). */
  stages?: Record<string, number | null | undefined>
}

export interface Segment {
  key: string
  label: string
  from: number
  to: number
  /** Grid lines, 1 to TIMELINE_COLUMNS + 1. */
  start: number
  end: number
}

export interface Marker {
  key: 'ttfb' | 'lcp' | 'ready'
  at: number
  line: number
}

export interface Timeline {
  segments: Segment[]
  markers: Marker[]
  /** LCP to Ready: what the customer sees before they can act. null without both. */
  gap: { ms: number; start: number; end: number } | null
}

/** What each serial step waits for, by the plain name the checkouts mark at its end. */
const STEP_LABELS: Record<string, string> = {
  ttfb: 'Waiting for the first byte',
  config: 'Config: the host settings',
  session: 'Session: player and eligibility',
  catalog: 'Catalog: payment methods',
  ready: 'Rendering until Ready',
}

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)

/** The grid line at `ms` on a scale of `scale` ms. */
export function lineAt(ms: number, scale: number): number {
  if (scale <= 0) return 1
  return 1 + Math.round(Math.min(1, Math.max(0, ms / scale)) * TIMELINE_COLUMNS)
}

export function buildTimeline(input: TimelineInput, scale: number): Timeline {
  if (!finite(input.ready)) return { segments: [], markers: [], gap: null }
  // The serial steps: 0 → TTFB → config → session → catalog → Ready, the ones this load has.
  const plain = Object.entries(PLAIN_MARKS).filter(([, name]) => name !== 'ready')
  const points: Array<{ key: string; at: number }> = [{ key: 'start', at: 0 }]
  if (finite(input.ttfb)) points.push({ key: 'ttfb', at: input.ttfb })
  for (const [stage, name] of plain) {
    const at = input.stages?.[stage]
    if (finite(at) && at <= input.ready) points.push({ key: name, at })
  }
  points.push({ key: 'ready', at: input.ready })
  points.sort((a, b) => a.at - b.at)
  const segments: Segment[] = []
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1]!.at
    const to = points[i]!.at
    const start = lineAt(from, scale)
    // At least one column wide, so a short step is still there to hover.
    const end = Math.max(start + 1, lineAt(to, scale))
    segments.push({ key: points[i]!.key, label: STEP_LABELS[points[i]!.key] ?? points[i]!.key, from, to, start: Math.min(start, TIMELINE_COLUMNS), end: Math.min(end, TIMELINE_COLUMNS + 1) })
  }
  const markers: Marker[] = []
  for (const key of ['ttfb', 'lcp', 'ready'] as const) {
    const at = input[key]
    if (finite(at)) markers.push({ key, at, line: Math.min(lineAt(at, scale), TIMELINE_COLUMNS) })
  }
  const gap = finite(input.lcp) ? { ms: Math.max(0, input.ready - input.lcp), start: Math.min(lineAt(input.lcp, scale), TIMELINE_COLUMNS), end: Math.max(Math.min(lineAt(input.lcp, scale), TIMELINE_COLUMNS) + 1, lineAt(input.ready, scale)) } : null
  return { segments, markers, gap }
}
