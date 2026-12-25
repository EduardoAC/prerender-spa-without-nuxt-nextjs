// Build-time stand-ins. Imported only by the server build (behind
// `import.meta.env.SSR`), so none of this ships to the browser.
//
// At build time there is no host, no user and no network. Each store phase
// gets an honest stand-in, marked `source: 'stand-in'`:
//  - foundations: the runtime context from the route (the locale's
//    translations go to vue-i18n, not to the store: standInTranslations)
//  - configuration: theme only. The host channel can't be known at build time,
//    so it stays undefined (honest optionality) until the handshake.
//  - session: no player (the UI shows a neutral placeholder, never an empty
//    state) and full eligibility, so every method of the market renders.
import type { Pinia } from 'pinia'
import type { PageModel } from '@/contract/page-model'
import { pageModelFromCanonicalPath } from '@/contract/page-model'
import { resolvePayments } from '@/payments/resolve'
import type { Eligibility } from '@/services/api'
import type { LocaleMessages } from '@/i18n'
import { STATIC_FLAGS } from '@/services/flags'
import { MARKETS, type RuntimeContext } from '@/startup/runtime-context'
import { useConfigurationStore } from '@/stores/configuration'
import { useFoundationsStore } from '@/stores/foundations'
import { usePaymentsStore } from '@/stores/payments'
import { useSessionStore } from '@/stores/session'

// The SPA's own translation files, precompiled by the same i18n plugin, bundled into the server build.
const translations = import.meta.glob<LocaleMessages>('../spa/translations/*.json', { eager: true, import: 'default' })
const limits = import.meta.glob<Eligibility>('../../fixtures/eligibility/*.json', { eager: true, import: 'default' })

// The build has no query string: the browser re-derives the URL settings and
// the start-up scenario from the address in the client upgrade.
export function buildTimeContext(page: PageModel): RuntimeContext {
  return { variant: __PRERENDER_PAY_VARIANT__, entry: 'ssg', version: __APP_VERSION__, page, exact: true, theme: 'light', url: {}, startup: 'default' }
}

/** Every method the market offers for the journey, enabled, with its published limits. */
export function standInEligibility(page: Pick<PageModel, 'market' | 'journey'>): Eligibility {
  const published = limits[`../../fixtures/eligibility/${page.market}-${page.journey}.json`]
  if (!published) throw new Error(`No published limits for ${page.market}/${page.journey}`)
  return { ...published, methods: published.methods.map((method) => ({ ...method, enabled: true })) }
}

/** The locale's translations, from the build: the text every prerendered page is rendered with. */
export function standInTranslations(locale: string): LocaleMessages {
  const messages = translations[`../spa/translations/${locale}.json`]
  if (!messages) throw new Error(`No translations for ${locale}`)
  return messages
}

export function applyStandIns(pinia: Pinia, routePath: string): RuntimeContext {
  const page = pageModelFromCanonicalPath(routePath, MARKETS)
  if (!page) throw new Error(`Not a prerender route: ${routePath}`)
  const context = buildTimeContext(page)
  const eligibility = standInEligibility(page)

  useFoundationsStore(pinia).setContext(context, 'stand-in')
  useConfigurationStore(pinia).setSettings({ theme: 'light' }, 'build', 'stand-in')
  useSessionStore(pinia).setSession(null, eligibility, 'stand-in')
  const resolution = resolvePayments({ market: MARKETS.markets[page.market]!, journey: page.journey, eligibility, flags: STATIC_FLAGS })
  usePaymentsStore(pinia).setResolved(resolution.methods, resolution.defaultMethod)
  return context
}
