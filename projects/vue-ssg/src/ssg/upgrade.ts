// The client upgrade: swap every build-time stand-in for its real value,
// BEFORE the live render. The order is the point:
//
//  0. Error monitoring is already running (main.ts starts it first). The
//     upgrade refuses to run without it: configuring monitoring inside the
//     upgrade is how it ends up reporting the build's environment.
//  1. Runtime context, re-derived from the URL (not the restored build state).
//  2. The real logger and host adapter. Metrics start here, after the
//     restore, with the page from the URL. (The vue-i18n instance is built
//     from the translations below after the upgrade, before the mount: main.ts.)
//  3. The settings handshake with the host.
//  4. Translations, player and eligibility (one parallel group). The
//     translations are the SPA's own chunk for the locale, from this build.
//     Before it, the SPA's opt-in remote setup (`?startup=serial|fixed`):
//     the same remote flags and config, in the same order, as the SPA.
//  5. Re-apply URL settings: the URL wins over the host and over the restored
//     build-time defaults (preselected method, theme, channel).
//  6. Payments resolution. The caller then mounts: the live render replaces
//     the prerendered DOM, and Ready fires once, when the default method mounts.
import { type Pinia, setActivePinia } from 'pinia'
import type { HostSettings } from '@/contract/handshake'
import { createMetricsCollector, type MetricsCollector } from '@/contract/metrics'
import { createHostAdapter, type HostAdapter } from '@/services/host-adapter'
import type { LocaleMessages } from '@/i18n'
import { createLogger } from '@/services/logger'
import { getMonitor } from '@/services/monitoring'
import { handshakeStep, initStoresStep, liveDataStep, mark, remoteSetupStep } from '@/startup/chain'
import { type LocationLike, resolveRuntimeContext, type RuntimeContext } from '@/startup/runtime-context'
import { useFoundationsStore } from '@/stores/foundations'

export interface UpgradeDeps {
  pinia: Pinia
  location: LocationLike
  adapter?: HostAdapter
  root?: { lang: string; classList: { toggle(name: string, force?: boolean): unknown } }
  build?: { variant: string; entry: 'spa' | 'ssg' | 'ssr'; version: string }
}

export interface UpgradeResult {
  context: RuntimeContext
  settings: HostSettings
  collector: MetricsCollector
  messages: LocaleMessages
}

export async function triggerClientUpgrade(deps: UpgradeDeps): Promise<UpgradeResult> {
  mark('upgrade:start')
  if (!getMonitor()) throw new Error('Start error monitoring before the client upgrade')
  setActivePinia(deps.pinia)

  // 1. The URL, not the build, says which page this is.
  const context = resolveRuntimeContext(deps.location, deps.build)
  useFoundationsStore().setContext(context)
  if (deps.root) deps.root.lang = context.page.locale

  // 2. Real services.
  const logger = createLogger(`${context.variant}:upgrade`)
  const adapter = deps.adapter ?? createHostAdapter({ variant: context.variant, version: context.version })
  const collector = createMetricsCollector({ variant: context.variant, entry: context.entry, page: context.page })

  // 3. Handshake. 5 happens inside it too: applyUrlSettings runs over the host's reply.
  const settings = await handshakeStep(adapter, context, collector)

  // 4. Live data, after the opt-in remote setup (a no-op in the default chain).
  const setup = await remoteSetupStep(context)
  const data = await liveDataStep(context, setup)

  // 5 + 6. Stores from live data, URL settings re-applied, payments resolved.
  initStoresStep(context, data, settings)
  deps.root?.classList.toggle('dark', settings.theme === 'dark')

  mark('upgrade:end')
  logger.info('client upgrade done', { channel: settings.channel, source: useFoundationsStore().source })
  return { context, settings, collector, messages: data.messages }
}
