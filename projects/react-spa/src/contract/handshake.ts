/**
 * Host handshake over `postMessage` (PLAN.md §0.4).
 *
 *   app  → host  { type: 'prerender-pay:hello', variant, version }
 *   host → app   { type: 'prerender-pay:settings', settings }
 *   app  → host  { type: 'prerender-pay:ready' }            (once)
 *   app  → host  { type: 'prerender-pay:metrics', ... }     (once, after Ready)
 *
 * The handshake is sequential: nothing after it can start until the host
 * replies. That makes it the first serial stage of the start-up chain.
 *
 * Canonical in `contract/`, copied into each project, kept in sync by
 * `scripts/check-sync.ts`.
 */

export type Channel = 'web' | 'android' | 'ios'
export type Theme = 'light' | 'dark'

export interface HostSettings {
  channel: Channel
  theme: Theme
  preselectedMethod?: string
  /** Epoch ms (`Date.now()`) when the host started loading the checkout. */
  hostStartTime: number
}

/**
 * Settings as the app holds them before the handshake has finished. At build
 * time there is no host, so the channel and the host start time are honestly
 * optional.
 */
export interface PartialHostSettings {
  channel?: Channel
  theme: Theme
  preselectedMethod?: string
  hostStartTime?: number
}

export interface HelloMessage {
  type: 'prerender-pay:hello'
  variant: string
  version: string
}

export interface SettingsMessage {
  type: 'prerender-pay:settings'
  settings: HostSettings
}

export interface ReadyMessage {
  type: 'prerender-pay:ready'
  variant: string
}

export const DEFAULT_HANDSHAKE_TIMEOUT_MS = 10_000

const CHANNELS: readonly Channel[] = ['web', 'android', 'ios']
const THEMES: readonly Theme[] = ['light', 'dark']

export function isChannel(value: unknown): value is Channel {
  return typeof value === 'string' && (CHANNELS as readonly string[]).includes(value)
}

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value)
}

export function defaultSettings(now: number = Date.now()): HostSettings {
  return { channel: 'web', theme: 'light', hostStartTime: now }
}

/** Settings passed in the URL (`?channel=ios&method=card&theme=dark`). */
export interface UrlSettings {
  channel?: Channel
  theme?: Theme
  preselectedMethod?: string
}

export function parseUrlSettings(search: string): UrlSettings {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const result: UrlSettings = {}
  const channel = params.get('channel')?.toLowerCase()
  const theme = params.get('theme')?.toLowerCase()
  const method = params.get('method')?.toLowerCase()
  if (isChannel(channel)) result.channel = channel
  if (isTheme(theme)) result.theme = theme
  if (method) result.preselectedMethod = method
  return result
}

/**
 * The URL wins over the host (and over build-time defaults). Call this after
 * the client upgrade, otherwise settings passed in the URL are lost: the
 * "ignored settings" handoff bug.
 */
export function applyUrlSettings<T extends PartialHostSettings>(settings: T, url: UrlSettings): T {
  return { ...settings, ...url }
}

/**
 * Honest optionality: once the handshake is over, the channel must be known.
 * Fail loudly instead of rendering for the wrong host.
 */
export function assertCompleteSettings(settings: PartialHostSettings): HostSettings {
  if (!settings.channel) {
    throw new Error('Host settings are incomplete: `channel` is still missing after the handshake.')
  }
  if (typeof settings.hostStartTime !== 'number') {
    throw new Error('Host settings are incomplete: `hostStartTime` is still missing after the handshake.')
  }
  return settings as HostSettings
}

export function isSettingsMessage(data: unknown): data is SettingsMessage {
  if (!data || typeof data !== 'object') return false
  const message = data as Partial<SettingsMessage>
  return (
    message.type === 'prerender-pay:settings' &&
    !!message.settings &&
    isChannel(message.settings.channel) &&
    typeof message.settings.hostStartTime === 'number'
  )
}

export interface HandshakeOptions {
  variant: string
  version: string
  timeoutMs?: number
  /** Injected for tests. */
  win?: Window
}

export interface HandshakeResult {
  settings: HostSettings
  source: 'host' | 'standalone' | 'timeout'
  waitedMs: number
}

/**
 * Send `prerender-pay:hello` and wait for `prerender-pay:settings`.
 * Standalone (`window.parent === window`) resolves immediately with defaults.
 * A host that never answers resolves with defaults after the timeout.
 */
export function requestSettings(options: HandshakeOptions): Promise<HandshakeResult> {
  const win = options.win ?? window
  const started = performance.now()
  const timeoutMs = options.timeoutMs ?? DEFAULT_HANDSHAKE_TIMEOUT_MS
  if (win.parent === win) {
    return Promise.resolve({ settings: defaultSettings(), source: 'standalone', waitedMs: 0 })
  }
  return new Promise((resolve) => {
    const finish = (settings: HostSettings, source: HandshakeResult['source']) => {
      win.removeEventListener('message', onMessage)
      clearTimeout(timer)
      resolve({ settings, source, waitedMs: performance.now() - started })
    }
    const onMessage = (event: MessageEvent) => {
      if (event.source !== win.parent || !isSettingsMessage(event.data)) return
      finish(event.data.settings, 'host')
    }
    const timer = setTimeout(() => finish(defaultSettings(), 'timeout'), timeoutMs)
    win.addEventListener('message', onMessage)
    const hello: HelloMessage = { type: 'prerender-pay:hello', variant: options.variant, version: options.version }
    // The settings are not secret, and the host checks `event.source`.
    win.parent.postMessage(hello, '*')
  })
}

/** Post a message to the host, if there is one. */
export function postToHost(message: object, win: Window = window): void {
  if (win.parent !== win) win.parent.postMessage(message, '*')
}
