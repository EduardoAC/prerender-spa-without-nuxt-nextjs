import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, test } from 'vitest'
import markets from '../../src/spa/contract/markets.json'
import { type MarketsConfig, pageModelFromCanonicalPath } from '../../src/spa/contract/page-model'
import { useCheckoutModel } from '../../src/spa/checkout/model'
import { createI18nFor } from '../../src/spa/i18n'
import { useConfigurationStore } from '../../src/spa/stores/configuration'
import { useFoundationsStore } from '../../src/spa/stores/foundations'
import { usePaymentsStore } from '../../src/spa/stores/payments'
import { useSessionStore } from '../../src/spa/stores/session'
import { applyStandIns, standInEligibility, standInTranslations } from '../../src/ssg/stand-ins'
import { prerenderRoutes } from '../../vite.ssg.config'

beforeEach(() => setActivePinia(createPinia()))

describe('routes are the dimensions', () => {
  test('one route per market × locale × journey, each a valid page model', () => {
    const routes = prerenderRoutes()
    expect(routes).toHaveLength(26)
    expect(routes).toContain('/pl/pl-PL/deposit/')
    for (const route of routes) expect(pageModelFromCanonicalPath(route, markets as MarketsConfig)).not.toBeNull()
  })
})

describe('build-time stand-ins', () => {
  test('full eligibility: every method of the market, enabled', () => {
    const config = markets as MarketsConfig
    for (const [market, marketConfig] of Object.entries(config.markets)) {
      for (const journey of config.journeys) {
        const methods = standInEligibility({ market, journey }).methods
        expect(methods.map((m) => m.id)).toEqual(marketConfig.methods[journey])
        expect(methods.every((m) => m.enabled)).toBe(true)
      }
    }
  })

  test('no player, no channel, and a neutral bank account: nothing the build cannot know', () => {
    const pinia = createPinia()
    applyStandIns(pinia, '/ro/ro-RO/withdrawal/')
    setActivePinia(pinia)
    expect(useSessionStore().player).toBeNull()
    expect(useSessionStore().source).toBe('stand-in')
    // Honest optionality: the channel stays undefined until the host says it.
    expect(useConfigurationStore().settings).toEqual({ theme: 'light' })
    expect(useConfigurationStore().handshake).toBe('build')
    expect(usePaymentsStore().defaultMethod).toBe('bank-transfer')
    const model = useCheckoutModel().value!
    expect(model.bankAccount).toEqual({ kind: 'unknown' })
    // The build renders text from the locale's own file, through vue-i18n.
    const { context, source } = useFoundationsStore()
    expect(source).toBe('stand-in')
    expect(createI18nFor(context!.page.locale, standInTranslations(context!.page.locale)).global.t('title.withdrawal')).toBe('Retrage din cont')
  })

  test('refuses a route that is not a page', () => {
    expect(() => applyStandIns(createPinia(), '/pl/pt-BR/deposit/')).toThrow(/Not a prerender route/)
  })
})
