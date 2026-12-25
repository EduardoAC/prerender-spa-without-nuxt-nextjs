// The SPA start-up chain, step by step and in order, so the waterfall reads
// like the list below (each step leaves a `performance.mark`):
//
//  1. HTML: an empty #app (index.html). The frame is blank.
//  2. Bootstrap (main.ts): entry JS and CSS, error monitoring, the runtime
//     context from the URL, then the skeleton is painted.
//  3. Settings handshake with the host. Sequential: nothing after it can start
//     until the host replies.
//  4. One parallel group: player, eligibility for the journey, translations.
//     Flags are static, but still an explicit step.
//  5. A new vue-i18n instance from the translations, installed on the app.
//     Then init the stores, then payments resolution (flags × eligibility),
//     then the checkout renders HIDDEN under the skeleton.
//  6. Each enabled method is its own async chunk, requested only now.
//  7. Ready when the default method mounts: the skeleton goes, the form is
//     visible and usable in the same frame (App.vue).
//
// The steps are exported one by one, because the prerender wrapper reuses
// them in its own order for the client upgrade.
import type { App } from 'vue'
import { applyUrlSettings, assertCompleteSettings, type HostSettings } from '@/contract/handshake'
import type { MetricsCollector } from '@/contract/metrics'
import { resolvePayments } from '@/payments/resolve'
import { api, type Eligibility, type Messages, type Player } from '@/services/api'
import { loadFlags, type Flags } from '@/services/flags'
import type { HostAdapter } from '@/services/host-adapter'
import { createI18nFor } from '@/services/i18n'
import { useConfigurationStore } from '@/stores/configuration'
import { useFoundationsStore } from '@/stores/foundations'
import { usePaymentsStore } from '@/stores/payments'
import { useSessionStore } from '@/stores/session'
import { MARKETS, type RuntimeContext } from './runtime-context'

export const mark = (name: string) => {
  if (typeof performance !== 'undefined') performance.mark(`acme:${name}`)
}

/** Step 3: the settings handshake. The URL wins over the host. */
export async function handshakeStep(adapter: HostAdapter, context: RuntimeContext, collector: MetricsCollector): Promise<HostSettings> {
  mark('handshake:start')
  const result = await adapter.connect()
  const settings = assertCompleteSettings(applyUrlSettings(result.settings, context.url))
  useConfigurationStore().setSettings(settings, result.source, 'live')
  collector.setHostStartTime(settings.hostStartTime)
  mark('handshake:end')
  return settings
}

export interface LiveData {
  player: Player
  eligibility: Eligibility
  messages: Messages
  flags: Flags
}

/** Step 4: one parallel group of live calls. */
export async function liveDataStep(context: RuntimeContext): Promise<LiveData> {
  mark('live-data:start')
  const { market, locale, journey } = context.page
  const flags = loadFlags()
  const [player, eligibility, messages] = await Promise.all([
    api.player(market),
    api.eligibility(market, journey),
    api.translations(locale),
  ])
  mark('live-data:end')
  return { player, eligibility, messages, flags }
}

/**
 * Step 5, first: a new vue-i18n instance from the live translations,
 * installed before anything renders text. The skeleton is already on screen,
 * but it has no translated copy; every component that calls useI18n() is
 * created later, under the hidden checkout, so no raw key reaches the screen.
 */
export function i18nStep(app: App, context: RuntimeContext, messages: Messages) {
  app.use(createI18nFor(context.page.locale, messages))
  mark('i18n')
}

/** Step 5, then: init the stores, then payments resolution. */
export function initStoresStep(context: RuntimeContext, data: LiveData, settings: { preselectedMethod?: string }) {
  useFoundationsStore().setMessages(data.messages, 'live')
  useSessionStore().setSession(data.player, data.eligibility, 'live')
  const resolution = resolvePayments({
    market: MARKETS.markets[context.page.market]!,
    journey: context.page.journey,
    eligibility: data.eligibility,
    flags: data.flags,
    preselected: settings.preselectedMethod,
  })
  usePaymentsStore().setResolved(resolution.methods, resolution.defaultMethod)
  mark('payments:resolved')
}

/** Steps 3 to 5. Steps 6 and 7 happen as the hidden checkout renders. */
export async function runStartupChain(deps: { app: App; context: RuntimeContext; adapter: HostAdapter; collector: MetricsCollector }) {
  usePaymentsStore().setLoading()
  const settings = await handshakeStep(deps.adapter, deps.context, deps.collector)
  const data = await liveDataStep(deps.context)
  i18nStep(deps.app, deps.context, data.messages)
  initStoresStep(deps.context, data, settings)
}
