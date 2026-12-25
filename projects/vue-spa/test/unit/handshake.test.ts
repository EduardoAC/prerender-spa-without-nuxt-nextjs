import { describe, expect, test } from 'vitest'
import { applyUrlSettings, assertCompleteSettings, isSettingsMessage, parseUrlSettings, requestSettings } from '../../src/contract/handshake'

describe('host handshake', () => {
  test('URL settings are parsed and validated', () => {
    expect(parseUrlSettings('?channel=IOS&method=card&theme=dark&channel=web')).toEqual({ channel: 'ios', preselectedMethod: 'card', theme: 'dark' })
    expect(parseUrlSettings('?channel=fax')).toEqual({})
  })

  test('the URL wins over the host', () => {
    const fromHost = { channel: 'web' as const, theme: 'light' as const, preselectedMethod: 'e-wallet', hostStartTime: 1 }
    expect(applyUrlSettings(fromHost, { channel: 'android', preselectedMethod: 'card' })).toEqual({ ...fromHost, channel: 'android', preselectedMethod: 'card' })
  })

  test('honest optionality: a missing channel fails loudly', () => {
    expect(() => assertCompleteSettings({ theme: 'light', hostStartTime: 1 })).toThrow(/channel/)
  })

  test('settings messages are validated', () => {
    expect(isSettingsMessage({ type: 'prerender-pay:settings', settings: { channel: 'ios', theme: 'light', hostStartTime: 1 } })).toBe(true)
    expect(isSettingsMessage({ type: 'prerender-pay:settings', settings: { channel: 'tv' } })).toBe(false)
  })

  test('standalone resolves at once, a silent host times out with defaults', async () => {
    const self: { parent?: unknown } = {}
    self.parent = self
    expect((await requestSettings({ variant: 'x', version: '1', win: self as Window })).source).toBe('standalone')
    const listeners: string[] = []
    const framed = {
      parent: { postMessage: () => {} },
      addEventListener: (name: string) => listeners.push(name),
      removeEventListener: () => {},
    } as unknown as Window
    const result = await requestSettings({ variant: 'x', version: '1', win: framed, timeoutMs: 20 })
    expect(result.source).toBe('timeout')
    expect(result.settings.channel).toBe('web')
    expect(listeners).toEqual(['message'])
  })
})
