// The edge server's control API: the network profile and cache mode are
// server-wide, because cookies set on localhost don't reach {market}.localhost.
export interface EdgeSession {
  /** A named profile, or `custom` for the round trips in `latency`. */
  profile: string
  cache: 'warm' | 'cold'
  latency?: { edge: number; origin: number; server: number }
  /** The downlink, shared by every response. Left out: not limited. */
  downloadKbps?: number
  /** The flags service's own wait, for the start-up scenarios. Left out: its usual 120 ms. */
  flagsWaitMs?: number
}

/** One edge network profile: a round trip in ms per destination (see the edge's PROFILES). */
export interface Profile {
  /** Browser → CDN edge: static files and SSR assets. */
  edge: number
  /** Browser → origin: the API and SSR documents. */
  origin: number
  /** SSR server → API, in the same region. */
  server: number
  label: string
}

/** Where the edge is: this origin when the edge serves the showcase, :8080 in `vite dev`. */
export const edgeOrigin = (location: { origin: string; port: string }, dev: boolean): URL =>
  new URL(dev ? 'http://localhost:8080' : location.origin)

export async function setEdgeSession(edge: URL, session: EdgeSession): Promise<EdgeSession> {
  const response = await fetch(new URL('/__edge/session', edge), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session) })
  if (!response.ok) throw new Error(`The edge refused the session (${response.status})`)
  return (await response.json()) as EdgeSession
}

export async function getProfiles(edge: URL): Promise<Record<string, Profile>> {
  const response = await fetch(new URL('/__edge/profiles', edge))
  if (!response.ok) throw new Error(`No profiles from the edge (${response.status})`)
  return (await response.json()) as Record<string, Profile>
}

export interface BuildReport {
  variant: string
  version: string
  strategy: 'spa' | 'ssg' | 'ssr'
  pages: number
  buildMs: number
  distBytes: number
  builtAt: string
}

/** `site` is the site's root: the edge's origin, or the GitHub Pages path. */
export async function getBuildReport(site: URL, variant: string): Promise<BuildReport | null> {
  try {
    const response = await fetch(new URL(`${variant}/build-report.json`, site), { cache: 'no-store' })
    return response.ok ? ((await response.json()) as BuildReport) : null
  } catch {
    return null
  }
}
