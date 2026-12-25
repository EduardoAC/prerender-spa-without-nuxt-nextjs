// The page can't set response headers, so it hands its API time to the
// custom server (scripts/start.mjs), which writes `Server-Timing` when the
// response headers go out. Keyed by a per-request id the server adds.
type Timings = Map<string, number>
const timings = ((globalThis as { __acmeServerTiming?: Timings }).__acmeServerTiming ??= new Map())

export function recordApiTime(requestId: string | null, apiMs: number) {
  if (requestId) timings.set(requestId, apiMs)
}
