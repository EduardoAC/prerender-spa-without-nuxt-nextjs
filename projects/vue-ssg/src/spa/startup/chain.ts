// The SPA start-up chain, step by step and in order, so the waterfall reads
// like the list below (each step leaves a `performance.mark`):
//
//  1. HTML: an empty #app (index.html). The frame is blank.
//  2. Bootstrap (main.ts): entry JS and CSS, error monitoring, the runtime
//     context from the URL, then the skeleton is painted.
//  3. Settings handshake with the host. Sequential: nothing after it can start
//     until the host replies.
//     (Opt-in, `?startup=serial|fixed`: remote flags and config, see
//     remoteSetupStep. The default chain skips this.)
//  4. One parallel group: player, eligibility for the journey, and the
//     locale's translations chunk. Flags are static, but still an explicit step.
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
import { type RemoteConfig, STARTUP_API } from '@/contract/startup'
import { resolvePayments } from '@/payments/resolve'
import { api, type Eligibility, type Player } from '@/services/api'
import { loadFlags, type Flags } from '@/services/flags'
import type { HostAdapter } from '@/services/host-adapter'
import { useConfigurationStore } from '@/stores/configuration'
import { usePaymentsStore } from '@/stores/payments'
import { useSessionStore } from '@/stores/session'
import { MARKETS, type RuntimeContext } from './runtime-context'
import { createI18nFor, type LocaleMessages, loadTranslations } from '@/i18n'

export const mark = (name: string) => {
  if (typeof performance !== 'undefined') performance.mark(`prerender-pay:${name}`)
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

/** The flags the payments resolution uses, and the remote config when the scenario fetches it. */
export interface RemoteSetup {
  flags: Flags
  /** Settles inside the parallel group (step 4), so a request started earlier overlaps it. */
  config: Promise<RemoteConfig | null>
}

const getJson = async <T>(path: string): Promise<T> => {
  const response = await fetch(path, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`GET ${path} → ${response.status}`)
  return (await response.json()) as T
}

/**
 * Between steps 3 and 4, for the opt-in scenarios only (contract/startup.ts).
 * The default chain uses the local flags and has no remote config.
 *
 * - serial: remote flags, then remote config, each awaited before the next
 *   step. Two more round trips to the origin, plus each server's wait, in
 *   front of everything else.
 * - fixed: the same two calls. The local flags are used at once and the
 *   remote answer arrives in the background; it's never applied to a form the
 *   customer may be filling in. The config request starts now and settles in
 *   the parallel group. (The session calls still wait for the handshake: the
 *   session comes from the host's settings.)
 */
export async function remoteSetupStep(context: RuntimeContext): Promise<RemoteSetup> {
  const { market } = context.page
  if (context.startup === 'serial') {
    mark('flags:start')
    const flags = await getJson<Flags>(STARTUP_API.flags)
    mark('flags:end')
    mark('config:start')
    const config = await getJson<RemoteConfig>(STARTUP_API.config(market))
    mark('config:end')
    return { flags, config: Promise.resolve(config) }
  }
  if (context.startup === 'fixed') {
    getJson<Flags>(STARTUP_API.flags).then(
      () => mark('flags:refreshed'),
      () => {}, // the local defaults stay; a real app would log it
    )
    return { flags: loadFlags(), config: getJson<RemoteConfig>(STARTUP_API.config(market)) }
  }
  return { flags: loadFlags(), config: Promise.resolve(null) }
}

export interface LiveData {
  player: Player
  eligibility: Eligibility
  messages: LocaleMessages
  flags: Flags
  config: RemoteConfig | null
}

/** Step 4: one parallel group: two live calls and the translations chunk (and the remote config, in the fixed scenario). */
export async function liveDataStep(context: RuntimeContext, setup: RemoteSetup = { flags: loadFlags(), config: Promise.resolve(null) }): Promise<LiveData> {
  mark('live-data:start')
  const { market, locale, journey } = context.page
  const [player, eligibility, messages, config] = await Promise.all([
    api.player(market),
    api.eligibility(market, journey),
    loadTranslations(locale),
    setup.config,
  ])
  mark('live-data:end')
  return { player, eligibility, messages, flags: setup.flags, config }
}

/**
 * Step 5, first: a new vue-i18n instance from the locale's translations,
 * installed before anything renders text. The skeleton is already on screen,
 * but it has no translated copy; every component that calls useI18n() is
 * created later, under the hidden checkout, so no raw key reaches the screen.
 */
export function i18nStep(app: App, context: RuntimeContext, messages: LocaleMessages) {
  app.use(createI18nFor(context.page.locale, messages))
  mark('i18n')
}

/** Step 5, then: init the stores, then payments resolution. */
export function initStoresStep(context: RuntimeContext, data: LiveData, settings: { preselectedMethod?: string }) {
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

/** Steps 3 to 5 (with the opt-in remote setup between 3 and 4). Steps 6 and 7 happen as the hidden checkout renders. */
export async function runStartupChain(deps: { app: App; context: RuntimeContext; adapter: HostAdapter; collector: MetricsCollector }) {
  usePaymentsStore().setLoading()
  const settings = await handshakeStep(deps.adapter, deps.context, deps.collector)
  const setup = await remoteSetupStep(deps.context)
  const data = await liveDataStep(deps.context, setup)
  i18nStep(deps.app, deps.context, data.messages)
  initStoresStep(deps.context, data, settings)
}
