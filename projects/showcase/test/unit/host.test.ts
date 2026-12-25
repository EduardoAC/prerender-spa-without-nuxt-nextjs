import { afterEach, describe, expect, test, vi } from 'vitest'
import { createHost, type HostWindow } from '../../src/lib/host'

function fakeWindow() {
  let listener: ((event: MessageEvent) => void) | null = null
  const win: HostWindow = {
    addEventListener: (_type, fn) => (listener = fn),
    removeEventListener: () => (listener = null),
  }
  const frame = { postMessage: vi.fn() }
  const send = (data: unknown, source: unknown = frame) => listener?.({ data, source } as MessageEvent)
  return { win, frame, send, attached: () => listener !== null }
}

afterEach(() => vi.useRealTimers())

describe('the host role', () => {
  test('answers hello with settings after the configured delay, with hostStartTime from when the frame started', () => {
    vi.useFakeTimers()
    const { win, frame, send } = fakeWindow()
    let clock = 1_000
    const host = createHost(win, { delayMs: 300, channel: 'web', theme: 'light' }, () => clock)
    const events = { onHello: vi.fn(), onReady: vi.fn(), onMetrics: vi.fn() }
    host.start('vue-ssg', () => frame as unknown as Window, 'run-1', events)
    clock = 1_040
    send({ type: 'prerender-pay:hello', variant: 'vue-ssg', version: '1.2.0' })
    expect(events.onHello).toHaveBeenCalledWith(40)
    vi.advanceTimersByTime(299)
    expect(frame.postMessage).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(frame.postMessage).toHaveBeenCalledWith({ type: 'prerender-pay:settings', settings: { channel: 'web', theme: 'light', hostStartTime: 1_000 } }, '*')
  })

  test('Ready and metrics go to the frame they came from; stale metrics and other windows are ignored', () => {
    const { win, frame, send } = fakeWindow()
    const host = createHost(win, { delayMs: 0, channel: 'web', theme: 'light' }, () => 0)
    const events = { onReady: vi.fn(), onMetrics: vi.fn() }
    host.start('react-ssr', () => frame as unknown as Window, 'run-2', events)
    send({ type: 'prerender-pay:ready', variant: 'react-ssr' })
    send({ type: 'prerender-pay:metrics', runId: 'run-1' })
    send({ type: 'prerender-pay:metrics', runId: 'run-2' }, { postMessage() {} })
    send({ type: 'prerender-pay:metrics', runId: 'run-2' })
    send({ type: 'something-else' })
    expect(events.onReady).toHaveBeenCalledTimes(1)
    expect(events.onMetrics).toHaveBeenCalledTimes(1)
  })

  test('dispose stops listening', () => {
    const fake = fakeWindow()
    createHost(fake.win, { delayMs: 0, channel: 'web', theme: 'light' }).dispose()
    expect(fake.attached()).toBe(false)
  })
})
