import { describe, expect, test } from 'vitest'
import { CUSTOM, describeNetwork, deviceInfo, edgeSession, latencyFor, networkLabel, parseLatency, parseMs } from '../../src/lib/network'

const profiles = { none: { edge: 0, origin: 0, server: 0, label: 'No added latency' }, 'high-latency': { edge: 20, origin: 100, server: 5, label: 'High latency' } }

describe('the network a run gets', () => {
  test('custom round trips: whole ms from 0 to 5000, or nothing', () => {
    expect(parseMs('150')).toBe(150)
    expect(parseMs(' 0 ')).toBe(0)
    for (const bad of ['', '-1', '1.5', 'abc', '5001']) expect(parseMs(bad)).toBeNull()
    expect(parseLatency({ edge: '10', origin: '250', server: '0' })).toEqual({ edge: 10, origin: 250, server: 0 })
    expect(parseLatency({ edge: '10', origin: '', server: '0' })).toBeNull()
  })

  test('a named profile uses the edge’s figures, custom uses yours', () => {
    expect(latencyFor('high-latency', profiles, null)).toMatchObject({ edge: 20, origin: 100, server: 5 })
    expect(latencyFor(CUSTOM, profiles, { edge: 1, origin: 2, server: 3 })).toEqual({ edge: 1, origin: 2, server: 3 })
    expect(latencyFor(CUSTOM, profiles, null)).toBeNull()
  })

  test('the edge session carries the custom latency and the downlink only when they apply', () => {
    expect(edgeSession('high-latency', 'cold', profiles['high-latency'], 'none')).toEqual({ profile: 'high-latency', cache: 'cold' })
    expect(edgeSession(CUSTOM, 'warm', { edge: 0, origin: 300, server: 5 }, '1600')).toEqual({ profile: CUSTOM, cache: 'warm', latency: { edge: 0, origin: 300, server: 5 }, downloadKbps: 1600 })
    // A slow flags service is sent only when it isn't the usual one.
    expect(edgeSession('high-latency', 'cold', profiles['high-latency'], 'none', '3000')).toEqual({ profile: 'high-latency', cache: 'cold', flagsWaitMs: 3000 })
    expect(edgeSession('high-latency', 'cold', profiles['high-latency'], 'none', 'usual')).toEqual({ profile: 'high-latency', cache: 'cold' })
  })

  test('labels and descriptions say what each request pays', () => {
    expect(networkLabel('high-latency', profiles['high-latency'], 'none')).toBe('high-latency')
    expect(networkLabel(CUSTOM, { edge: 0, origin: 150, server: 0 }, '1600')).toBe('custom 0/150/0 ms, 1.6 Mbps')
    expect(networkLabel('none', profiles.none, '400')).toBe('none, 400 kbps')
    expect(networkLabel('high-latency', profiles['high-latency'], 'none', '3000')).toBe('high-latency, flags 3000 ms')
    expect(describeNetwork({ edge: 20, origin: 100, server: 5 }, 'none').map((item) => item.value)).toEqual(['20 ms', '100 ms', '5 ms', 'unlimited'])
  })

  test('the device line uses what the browser reports, and nothing when it doesn’t', () => {
    expect(deviceInfo({ hardwareConcurrency: 8, deviceMemory: 8 })).toEqual({ cores: 8, memoryGb: 8 })
    expect(deviceInfo({})).toEqual({ cores: null, memoryGb: null })
  })
})
