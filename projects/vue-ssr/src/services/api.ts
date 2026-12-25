import type { Journey, MethodId } from '@/contract/page-model'

export interface Player {
  id: string
  name: string
  balance: number
  currency: string
  bankAccount: { label: string } | null
}

export interface EligibleMethod {
  id: MethodId
  enabled: boolean
  min: number
  max: number
}

export interface Eligibility {
  market: string
  journey: Journey
  methods: EligibleMethod[]
}

/** Translations for one locale: nested keys, string leaves (scripts/check-i18n.ts enforces it). */
export interface Messages {
  [key: string]: string | Messages
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`GET ${path} → ${response.status}`)
  return (await response.json()) as T
}

export const api = {
  player: (market: string) => getJson<Player>(`/api/${market}/player`),
  eligibility: (market: string, journey: Journey) => getJson<Eligibility>(`/api/${market}/eligibility?journey=${journey}`),
  translations: (locale: string) => getJson<Messages>(`/i18n/${locale}.json`),
}
