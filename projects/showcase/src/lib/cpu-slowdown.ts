// A slower CPU for the in-browser lab, where there's no Chrome DevTools Protocol.
//
// On GitHub Pages the checkouts load from the showcase's own origin, so the
// browser runs them on the showcase's main thread. The showcase can take a share
// of that thread: every millisecond that something else ran on it since its
// last turn costs (rate - 1) milliseconds more, spent busy-waiting. JavaScript,
// style, layout and paint on that thread all take about `rate` times longer, as
// on a slower phone. Network, decoding and the compositor run on other threads
// and aren't slowed, and that's true of Chrome's own CPU throttling too.
//
// It's an approximation, measured against Chrome's 4× and 6× throttling: Ready
// within about 10% for the SPAs, and about 25–30% early for the SSG wrappers,
// whose HTML parsing runs ahead of the slowdown's turns.
//
// It does nothing to a checkout on another origin (behind the local edge each one
// has its own subdomain and its own thread): there, the local lab does the work.

/** Never pay more than this in one turn: a hidden tab's throttled timers would otherwise freeze the page. */
export const MAX_DEBT_MS = 250

/** How long to busy-wait for `othersMs` of someone else's work on the thread, at `rate` times slower. */
export const debtMs = (othersMs: number, rate: number): number => Math.min(MAX_DEBT_MS, Math.max(0, othersMs) * Math.max(0, rate - 1))

export interface Slowdown {
  stop(): void
  /** Work of the lab's own (filming) that isn't the checkout's: it costs nothing extra. */
  exempt(ms: number): void
}

interface PostTaskScheduler {
  postTask(callback: () => void, options: { priority: 'user-blocking'; delay: number }): Promise<unknown>
}

export function startCpuSlowdown(rate: number): Slowdown {
  if (rate <= 1) return { stop() {}, exempt() {} }
  let stopped = false
  let last = performance.now()
  let exempted = 0

  const pay = () => {
    const now = performance.now()
    const end = now + debtMs(now - last - exempted, rate)
    exempted = 0
    while (performance.now() < end) {
      // Busy: the thread is the slower CPU's for this long.
    }
    last = performance.now()
  }

  // A turn every millisecond, ahead of normal tasks, so the checkout can't run far ahead of its debt.
  // Browsers without scheduler.postTask get a message loop, which gets its turn less often.
  const scheduler = (globalThis as { scheduler?: PostTaskScheduler }).scheduler
  const channel = scheduler ? null : new MessageChannel()
  const next = () => (scheduler ? void scheduler.postTask(tick, { priority: 'user-blocking', delay: 1 }).catch(() => {}) : channel!.port2.postMessage(0))
  function tick() {
    if (stopped) return
    pay()
    next()
  }
  if (channel) channel.port1.onmessage = tick
  // And before every frame is painted, so a paint can't jump ahead of the debt.
  const beforePaint = () => {
    if (stopped) return
    pay()
    requestAnimationFrame(beforePaint)
  }
  next()
  requestAnimationFrame(beforePaint)

  return {
    stop() {
      stopped = true
      channel?.port1.close()
    },
    exempt(ms) {
      exempted += ms
    },
  }
}
