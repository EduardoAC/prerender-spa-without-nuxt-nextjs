// The network a run gets: the edge's round trips per destination and its
// downlink. Both are applied on the edge server, so they work in any browser.
// CPU and memory can't be limited from a page; the device line says so.
import type { EdgeSession, Profile } from '@/lib/edge'

/** The profile value for your own round trips. */
export const CUSTOM = 'custom'

export interface Latency {
  edge: number
  origin: number
  server: number
}

/** What the edge accepts, as its LIMITS. */
export const MAX_LATENCY_MS = 5000

/** Downlink presets, in kilobits per second; the figures DevTools uses for its presets. */
export const BANDWIDTHS: Array<{ value: string; label: string; kbps: number | null }> = [
  { value: 'none', label: 'Unlimited', kbps: null },
  { value: '9000', label: 'Fast 4G · 9 Mbps', kbps: 9000 },
  { value: '1600', label: 'Slow 4G · 1.6 Mbps', kbps: 1600 },
  { value: '400', label: '3G · 400 kbps', kbps: 400 },
]

export const kbpsOf = (bandwidth: string): number | null => BANDWIDTHS.find((b) => b.value === bandwidth)?.kbps ?? null

/** Whole milliseconds from 0 to MAX_LATENCY_MS, or null for anything else. */
export function parseMs(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const value = Number(text)
  return value <= MAX_LATENCY_MS ? value : null
}

/** The custom round trips, or null while any of them is invalid. */
export function parseLatency(input: Record<keyof Latency, string>): Latency | null {
  const edge = parseMs(input.edge)
  const origin = parseMs(input.origin)
  const server = parseMs(input.server)
  return edge === null || origin === null || server === null ? null : { edge, origin, server }
}

/** The round trips a run pays: a named profile's, or your own. */
export const latencyFor = (profile: string, profiles: Record<string, Profile>, custom: Latency | null): Latency | null =>
  profile === CUSTOM ? custom : profiles[profile] ?? null

/**
 * The flags service's wait: as usual, or slow. It matters only to the serial
 * and fixed start-up chains, the ones that call it (`contract/startup.ts`).
 */
export const FLAGS_WAITS: Array<{ value: string; label: string; ms: number | null }> = [
  { value: 'usual', label: 'Usual · 120 ms', ms: null },
  { value: '1000', label: 'Slow · 1 s', ms: 1000 },
  { value: '3000', label: 'Very slow · 3 s', ms: 3000 },
]

export const flagsWaitOf = (flags: string): number | null => FLAGS_WAITS.find((f) => f.value === flags)?.ms ?? null

/** The session the edge gets for a run. */
export function edgeSession(profile: string, cache: 'warm' | 'cold', custom: Latency | null, bandwidth: string, flags = 'usual'): EdgeSession {
  const kbps = kbpsOf(bandwidth)
  const flagsWaitMs = flagsWaitOf(flags)
  return {
    profile,
    cache,
    ...(profile === CUSTOM && custom ? { latency: custom } : {}),
    ...(kbps ? { downloadKbps: kbps } : {}),
    ...(flagsWaitMs === null ? {} : { flagsWaitMs }),
  }
}

const rate = (kbps: number) => (kbps >= 1000 ? `${kbps / 1000} Mbps` : `${kbps} kbps`)

/** How a run's network is recorded with its results: `high-latency`, or `custom 0/150/0 ms, 1.6 Mbps, flags 3000 ms`. */
export function networkLabel(profile: string, latency: Latency | null, bandwidth: string, flags = 'usual'): string {
  const kbps = kbpsOf(bandwidth)
  const flagsWaitMs = flagsWaitOf(flags)
  const base = profile === CUSTOM && latency ? `custom ${latency.edge}/${latency.origin}/${latency.server} ms` : profile
  return [base, ...(kbps ? [rate(kbps)] : []), ...(flagsWaitMs === null ? [] : [`flags ${flagsWaitMs} ms`])].join(', ')
}

/** What each request pays, in words, for the controls. */
export function describeNetwork(latency: Latency, bandwidth: string): Array<{ label: string; value: string }> {
  const kbps = kbpsOf(bandwidth)
  return [
    { label: 'Static files and SSR assets (CDN edge)', value: `${latency.edge} ms` },
    { label: 'API calls and SSR documents (origin)', value: `${latency.origin} ms` },
    { label: 'SSR server → API (same region)', value: `${latency.server} ms` },
    { label: 'Downlink, shared by every file', value: kbps ? rate(kbps) : 'unlimited' },
  ]
}

/** What the browser says about the device. `deviceMemory` is Chromium-only and rounded down on purpose, so it's approximate. */
export function deviceInfo(nav: { hardwareConcurrency?: number; deviceMemory?: number }): { cores: number | null; memoryGb: number | null } {
  return { cores: nav.hardwareConcurrency ?? null, memoryGb: nav.deviceMemory ?? null }
}
