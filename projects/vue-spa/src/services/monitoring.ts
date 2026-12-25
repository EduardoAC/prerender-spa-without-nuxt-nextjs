// A stand-in for an error-monitoring SDK. Two rules from the handoff:
//  - Start it FIRST, before anything else can fail (otherwise early errors are
//    lost, and an upgrade that configures it later reports the wrong environment).
//  - Use ONE shared config for every entry, or each entry samples traces
//    differently and the numbers can't be compared.

export interface MonitoringConfig {
  /** Fraction of page loads that send a performance trace. */
  tracesSampleRate: number
  release: string
}

export const MONITORING_CONFIG: MonitoringConfig = {
  tracesSampleRate: 0.01,
  release: `prerender-pay-checkout@${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}`,
}

export interface Monitor {
  environment: string
  config: MonitoringConfig
  startedAt: number
  errors: unknown[]
  capture(error: unknown): void
}

let current: Monitor | null = null

/** The environment comes from where the page really runs, never from the build. */
export function environmentFromHost(host: string): string {
  const name = host.toLowerCase().replace(/:\d+$/, '')
  if (name === 'localhost' || name.endsWith('.localhost') || name === '127.0.0.1') return 'local'
  if (name.includes('staging')) return 'staging'
  return 'production'
}

export function startMonitoring(config: MonitoringConfig = MONITORING_CONFIG): Monitor {
  if (current) return current
  const monitor: Monitor = {
    environment: environmentFromHost(window.location.host),
    config,
    startedAt: performance.now(),
    errors: [],
    capture(error) {
      monitor.errors.push(error)
      console.error('[monitoring]', error)
    },
  }
  window.addEventListener('error', (event) => monitor.capture(event.error ?? event.message))
  window.addEventListener('unhandledrejection', (event) => monitor.capture(event.reason))
  current = monitor
  return monitor
}

export function getMonitor(): Monitor | null {
  return current
}
