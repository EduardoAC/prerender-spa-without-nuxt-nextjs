// The host role (PLAN.md §0.4): the showcase embeds each checkout in an iframe
// and answers its handshake, the way a real host app would.
import type { Channel, HostSettings, Theme } from '../contract/handshake'
import type { MetricsMessage, VitalsMessage } from '../contract/metrics'

export interface HostOptions {
  /** Delay before answering `prerender-pay:hello`: a slow host. */
  delayMs: number
  channel: Channel
  theme: Theme
}

export interface FrameEvents {
  onHello?(at: number): void
  onReady?(at: number): void
  onMetrics?(message: MetricsMessage): void
  /** INP and CLS after the metrics, whenever they change. */
  onVitals?(message: VitalsMessage): void
}

interface Slot {
  frame: () => Window | null
  runId: string | null
  hostStartTime: number
  events: FrameEvents
}

type Listener = (event: MessageEvent) => void
export interface HostWindow {
  addEventListener(type: 'message', listener: Listener): void
  removeEventListener(type: 'message', listener: Listener): void
}

export interface Host {
  /** Call right before navigating the frame: sets `hostStartTime` and the run being waited for. */
  start(slotId: string, frame: () => Window | null, runId: string, events: FrameEvents): void
  setOptions(options: Partial<HostOptions>): void
  dispose(): void
}

export function createHost(win: HostWindow, initial: HostOptions, now: () => number = Date.now): Host {
  let options = { ...initial }
  const slots = new Map<string, Slot>()

  const listener: Listener = (event) => {
    const data = event.data as { type?: string; runId?: string | null } | null
    if (!data?.type?.startsWith('prerender-pay:')) return
    const slot = [...slots.values()].find((candidate) => candidate.frame() !== null && candidate.frame() === event.source)
    if (!slot) return
    if (data.type === 'prerender-pay:hello') {
      slot.events.onHello?.(now() - slot.hostStartTime)
      const settings: HostSettings = { channel: options.channel, theme: options.theme, hostStartTime: slot.hostStartTime }
      const source = event.source as Window
      setTimeout(() => source.postMessage({ type: 'prerender-pay:settings', settings }, '*'), options.delayMs)
    } else if (data.type === 'prerender-pay:ready') {
      slot.events.onReady?.(now() - slot.hostStartTime)
    } else if (data.type === 'prerender-pay:metrics' && data.runId === slot.runId) {
      // Metrics from an earlier run of the same frame are ignored.
      slot.events.onMetrics?.(data as MetricsMessage)
    } else if (data.type === 'prerender-pay:vitals' && data.runId === slot.runId) {
      slot.events.onVitals?.(data as VitalsMessage)
    }
  }
  win.addEventListener('message', listener)

  return {
    start(slotId, frame, runId, events) {
      slots.set(slotId, { frame, runId, hostStartTime: now(), events })
    },
    setOptions(next) {
      options = { ...options, ...next }
    },
    dispose() {
      win.removeEventListener('message', listener)
      slots.clear()
    },
  }
}
