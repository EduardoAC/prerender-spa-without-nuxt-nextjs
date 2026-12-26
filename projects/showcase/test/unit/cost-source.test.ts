import { describe, expect, test } from 'vitest'
import { describeCostSource } from '../../src/lib/costs'

describe('what the costs come from', () => {
  test('nothing measured', () => {
    expect(describeCostSource([])).toBeNull()
    expect(describeCostSource([{ key: 'vue-spa', runs: 0, networks: [] }])).toBeNull()
  })

  test('runs loaded alone, on one network', () => {
    const rows = ['vue-spa', 'vue-ssg', 'vue-ssr'].map((key) => ({ key, runs: 5, networks: ['high-latency, 1.6 Mbps'] }))
    expect(describeCostSource(rows)).toBe('From 5 runs of each of 3 checkouts, loaded alone. Network: high-latency, 1.6 Mbps.')
  })

  test('the race, or a mix, on more than one network', () => {
    expect(describeCostSource([{ key: 'vue-spa@concurrent', runs: 1, networks: ['none'] }])).toBe(
      'From 1 run of one checkout, from the race, loaded together, so slower than each would be alone. Network: no added latency.',
    )
    expect(describeCostSource([{ key: 'vue-spa', runs: 5, networks: ['a'] }, { key: 'react-spa@concurrent', runs: 2, networks: ['b'] }])).toBe(
      'From 2 to 5 runs of each of 2 checkouts, some loaded alone, some from the race. Network: more than one, so the medians mix them.',
    )
  })
})
