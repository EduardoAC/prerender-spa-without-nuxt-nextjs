import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { parseStartupScenario, STARTUP_API } from '../../src/contract/startup'
import { STATIC_FLAGS } from '../../src/services/flags'
import { liveDataStep, remoteSetupStep } from '../../src/startup/chain'
import { resolveRuntimeContext } from '../../src/startup/runtime-context'

const build = { variant: 'spa-under-test', entry: 'spa' as const, version: '1.2.0' }
const at = (search: string) => resolveRuntimeContext({ host: 'pl.localhost', pathname: '/deposit', search }, build)
const fixture = (path: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${path}`, import.meta.url), 'utf8'))

/** A fake API: answers every path from fixtures/, and logs when each request starts and settles. */
function api({ hold = [] as string[] } = {}) {
  const events: string[] = []
  const held: Array<() => void> = []
  vi.stubGlobal('fetch', async (path: string) => {
    events.push(`start ${path}`)
    const file =
      path === STARTUP_API.flags ? 'flags.json'
      : path.endsWith('/config') ? `config/${path.split('/')[2]}.json`
      : path.includes('/player') ? `player/${path.split('/')[2]}.json`
      : `eligibility/${path.split('/')[2]}-${new URL(path, 'http://x').searchParams.get('journey')}.json`
    await new Promise((resolve) => setTimeout(resolve, 5)) // a round trip
    if (hold.includes(path)) await new Promise<void>((resolve) => held.push(resolve))
    events.push(`done ${path}`)
    return { ok: true, json: async () => fixture(file) }
  })
  return { events, release: () => held.forEach((resolve) => resolve()) }
}

afterEach(() => vi.unstubAllGlobals())

describe('start-up scenarios (?startup=)', () => {
  test('the URL picks the scenario; anything else is the default chain', () => {
    expect(parseStartupScenario('?locale=pl-PL&startup=serial')).toBe('serial')
    expect(parseStartupScenario('?startup=fixed')).toBe('fixed')
    expect(parseStartupScenario('?startup=fast')).toBe('default')
    expect(parseStartupScenario('')).toBe('default')
    expect(at('?locale=pl-PL&startup=serial').startup).toBe('serial')
    expect(at('?locale=pl-PL').startup).toBe('default')
  })

  test('default: no remote flags, no remote config, the local flags', async () => {
    const { events } = api()
    const setup = await remoteSetupStep(at('?locale=pl-PL'))
    expect(events).toEqual([])
    expect(setup.flags).toEqual(STATIC_FLAGS)
    expect(await setup.config).toBeNull()
  })

  test('serial: flags, then config, each finished before the next request starts, all before the session calls', async () => {
    const { events } = api()
    const context = at('?locale=pl-PL&startup=serial')
    const setup = await remoteSetupStep(context)
    const data = await liveDataStep(context, setup)
    expect(events.slice(0, 4)).toEqual(['start /api/flags', 'done /api/flags', 'start /api/pl/config', 'done /api/pl/config'])
    expect(events.indexOf('start /api/pl/player')).toBeGreaterThan(events.indexOf('done /api/pl/config'))
    expect(data.flags).toEqual(fixture('flags.json'))
    expect(data.config).toEqual(fixture('config/pl.json'))
  })

  test('fixed: a flags service that never answers holds nothing up; config runs with the session calls', async () => {
    const { events, release } = api({ hold: [STARTUP_API.flags] })
    const context = at('?locale=pl-PL&startup=fixed')
    const setup = await remoteSetupStep(context)
    const data = await liveDataStep(context, setup)
    expect(events).not.toContain('done /api/flags')
    // config starts before the session calls and settles in the same group.
    expect(events.indexOf('start /api/pl/config')).toBeLessThan(events.indexOf('start /api/pl/player'))
    expect(events.indexOf('done /api/pl/config')).toBeGreaterThan(events.indexOf('start /api/pl/player'))
    expect(data.flags).toEqual(STATIC_FLAGS)
    expect(data.config).toEqual(fixture('config/pl.json'))
    release()
  })
})
