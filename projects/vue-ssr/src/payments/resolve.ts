import type { MarketConfig, Journey, MethodId } from '@/contract/page-model'
import type { Eligibility } from '@/services/api'
import type { Flags } from '@/services/flags'

export interface ResolvedMethod {
  id: MethodId
  min: number
  max: number
}

export interface PaymentsResolution {
  methods: ResolvedMethod[]
  defaultMethod: MethodId | null
}

/**
 * Payments resolution: the market's methods for the journey (in market
 * order, default first) × eligibility × flags. A preselected method wins when
 * it is available.
 */
export function resolvePayments(input: {
  market: MarketConfig
  journey: Journey
  eligibility: Eligibility
  flags: Flags
  preselected?: string
}): PaymentsResolution {
  const eligible = new Map(input.eligibility.methods.filter((m) => m.enabled).map((m) => [m.id, m]))
  const methods = input.market.methods[input.journey]
    .filter((id) => input.flags[`method.${id}`] && eligible.has(id))
    .map((id) => ({ id, min: eligible.get(id)!.min, max: eligible.get(id)!.max }))
  const preselected = methods.find((m) => m.id === input.preselected)
  return { methods, defaultMethod: preselected?.id ?? methods[0]?.id ?? null }
}
