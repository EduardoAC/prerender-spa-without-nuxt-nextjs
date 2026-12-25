import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { HostAdapter } from '../../src/spa/services/host-adapter'
import { getMonitor, MONITORING_CONFIG, startMonitoring } from '../../src/spa/services/monitoring'
import { useConfigurationStore } from '../../src/spa/stores/configuration'
import { useFoundationsStore } from '../../src/spa/stores/foundations'
import { usePaymentsStore } from '../../src/spa/stores/payments'
import { useSessionStore } from '../../src/spa/stores/session'
import { applyStandIns } from '../../src/ssg/stand-ins'
import { triggerClientUpgrade } from '../../src/ssg/upgrade'
import { readJson } from '../fixtures'

const build = { variant: 'vue-ssg', entry: 'ssg' as const, version: '1.2.0' }

/** A page restored from the build: stand-in state, as `window.__INITIAL_STATE__` carries it. */
function restoredPinia(route = '/pl/pl-PL/deposit/') {
  const buildPinia = createPinia()
  applyStandIns(buildPinia, route)
  const pinia = createPinia()
  pinia.state.value = JSON.parse(JSON.stringify(buildPinia.state.value))
  setActivePinia(pinia)
  return pinia
}

function harness(hostSettings: Record<string, unknown>) {
  const events: string[] = []
  vi.stubGlobal('fetch', async (path: string) => {
    events.push(`fetch ${path}`)
    const file = path === '/api/flags'
      ? 'fixtures/flags.json'
      : path.endsWith('/config')
        ? `fixtures/config/${path.split('/')[2]}.json`
        : path.includes('/player')
          ? `fixtures/player/${path.split('/')[2]}.json`
          : `fixtures/eligibility/${path.split('/')[2]}-${new URL(path, 'http://x').searchParams.get('journey')}.json`
    return { ok: true, json: async () => readJson(file) }
  })
  const adapter: HostAdapter = {
    connect: async () => {
      events.push('handshake')
      return { settings: { hostStartTime: 1, ...hostSettings } as never, source: 'host', waitedMs: 1 }
    },
  }
  const classes = new Set<string>()
  const root = { lang: 'en', classList: { toggle: (name: string, force?: boolean) => (force ? classes.add(name) : classes.delete(name)) } }
  return { events, adapter, root, classes }
}

const at = (page: string, search: string) => ({ host: 'pl.localhost:8080', pathname: `/vue-ssg/v1.2.0/${page}`, search })

afterEach(() => vi.unstubAllGlobals())

describe('client upgrade', () => {
  test('wrong environment: refuses to run before error monitoring has started', async () => {
    expect(getMonitor()).toBeNull()
    const { adapter } = harness({ channel: 'web', theme: 'light' })
    await expect(triggerClientUpgrade({ pinia: restoredPinia(), location: at('deposit', '?locale=pl-PL'), adapter, build })).rejects.toThrow(/monitoring/)
  })

  test('monitoring takes its environment from where the page runs, with one shared config', () => {
    vi.stubGlobal('window', { location: { host: 'pl.localhost:8080' }, addEventListener() {} })
    const monitor = startMonitoring(MONITORING_CONFIG)
    expect(monitor.environment).toBe('local')
    // Over-sampled traces: a second entry can't start it again with other settings.
    expect(startMonitoring({ tracesSampleRate: 1, release: 'other' })).toBe(monitor)
    expect(getMonitor()!.config.tracesSampleRate).toBe(0.01)
  })

  test('order: context → handshake → one parallel group: live calls and the translations chunk', async () => {
    const { events, adapter, root } = harness({ channel: 'web', theme: 'light' })
    const { messages } = await triggerClientUpgrade({ pinia: restoredPinia(), location: at('deposit', '?locale=pl-PL'), adapter, root, build })
    expect(events[0]).toBe('handshake')
    expect(events.slice(1).sort()).toEqual(['fetch /api/pl/eligibility?journey=deposit', 'fetch /api/pl/player'])
    expect(JSON.stringify((messages.title as Record<string, unknown>).deposit)).toContain('Zasil swoje konto')
    expect(root.lang).toBe('pl-PL')
    expect(useFoundationsStore().source).toBe('live')
    expect(useSessionStore().source).toBe('live')
    expect(useSessionStore().player?.name).toBe('Jan Nowak')
  })

  test('?startup=serial: the same remote flags and config as the SPA, after the handshake and before the live calls', async () => {
    const { events, adapter, root } = harness({ channel: 'web', theme: 'light' })
    await triggerClientUpgrade({ pinia: restoredPinia(), location: at('deposit', '?locale=pl-PL&startup=serial'), adapter, root, build })
    expect(events.slice(0, 3)).toEqual(['handshake', 'fetch /api/flags', 'fetch /api/pl/config'])
    expect(events.slice(3).sort()).toEqual(['fetch /api/pl/eligibility?journey=deposit', 'fetch /api/pl/player'])
  })

  test('ignored settings: URL settings win over the host and over the restored build defaults', async () => {
    const pinia = restoredPinia()
    expect(usePaymentsStore().selected).toBe('instant-transfer') // what the build rendered
    const { adapter, root, classes } = harness({ channel: 'web', theme: 'light', preselectedMethod: 'e-wallet' })
    await triggerClientUpgrade({ pinia, location: at('deposit', '?locale=pl-PL&method=card&theme=dark&channel=ios'), adapter, root, build })
    expect(usePaymentsStore().selected).toBe('card')
    expect(useConfigurationStore().settings).toMatchObject({ channel: 'ios', theme: 'dark', preselectedMethod: 'card' })
    expect(useConfigurationStore().source).toBe('live')
    expect(classes.has('dark')).toBe(true)
  })

  test('the page comes from the URL, not from the restored state', async () => {
    const pinia = restoredPinia('/pl/pl-PL/deposit/')
    const { adapter } = harness({ channel: 'web', theme: 'light' })
    const { context } = await triggerClientUpgrade({ pinia, location: at('withdrawal', '?locale=pl-PL'), adapter, build })
    expect(context.page).toEqual({ market: 'pl', locale: 'pl-PL', journey: 'withdrawal', version: '1.2.0' })
    expect(usePaymentsStore().defaultMethod).toBe('bank-transfer')
  })

  test('honest optionality: a host that never sends a channel fails loudly', async () => {
    const { adapter } = harness({ theme: 'light' })
    await expect(triggerClientUpgrade({ pinia: restoredPinia(), location: at('deposit', '?locale=pl-PL'), adapter, build })).rejects.toThrow(/channel/)
  })
})
