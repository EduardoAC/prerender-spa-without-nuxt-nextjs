// A minimal host for browser tests: embeds the checkout in an iframe and
// answers the settings handshake, the way the showcase (or a real host app) does.
export interface HostRun {
  frame: HTMLIFrameElement
  messages: Array<Record<string, unknown> & { type: string }>
  // biome-ignore lint: the metrics payload is asserted field by field
  metrics: Promise<{ [key: string]: any; metrics: any }>
  close(): void
}

export function embed(src: string, settings: Record<string, unknown> = { channel: 'web', theme: 'light' }, replyDelayMs = 0): HostRun {
  const frame = document.createElement('iframe')
  frame.style.width = '480px'
  frame.style.height = '900px'
  const messages: HostRun['messages'] = []
  let resolveMetrics: (m: never) => void
  const metrics = new Promise<never>((resolve) => (resolveMetrics = resolve))
  const hostStartTime = Date.now()
  const onMessage = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || !event.data?.type) return
    messages.push(event.data)
    if (event.data.type === 'prerender-pay:hello') {
      setTimeout(() => frame.contentWindow?.postMessage({ type: 'prerender-pay:settings', settings: { ...settings, hostStartTime } }, '*'), replyDelayMs)
    }
    if (event.data.type === 'prerender-pay:metrics') resolveMetrics(event.data as never)
  }
  window.addEventListener('message', onMessage)
  frame.src = src
  document.body.append(frame)
  return {
    frame,
    messages,
    metrics,
    close() {
      window.removeEventListener('message', onMessage)
      frame.remove()
    },
  }
}

export async function requestLog(origin: string): Promise<Array<{ at: number; path: string }>> {
  return (await fetch(`${origin}/__log`)).json()
}
