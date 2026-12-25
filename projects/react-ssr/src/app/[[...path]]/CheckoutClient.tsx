'use client'
// Browser side: monitoring has already started (src/instrumentation-client.ts)
// → hydrate → settings handshake → Ready.
// i18next: a new instance from the messages in the props, so one per request
// on the server, and in the browser one from the same messages (the RSC
// payload carries them: no translations request), so hydration matches.
// Ready waits for both the hydrated default method AND the handshake.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { I18nextProvider } from 'react-i18next'
import { Container } from 'styled-system/jsx'
import type { CheckoutData } from '@/checkout/load'
import { methodComponents } from '@/checkout/methods'
import { buildCheckoutModel } from '@/checkout/model'
import { CheckoutView } from '@/components/checkout/CheckoutView'
import { Alert } from '@/components/ui'
import { applyUrlSettings, assertCompleteSettings } from '@/contract/handshake'
import { createMetricsCollector, type MetricsCollector } from '@/contract/metrics'
import { createHostAdapter } from '@/services/host-adapter'
import { createI18nFor } from '@/services/i18n'
import { createLogger } from '@/services/logger'

const logger = createLogger(__PRERENDER_PAY_VARIANT__)

export function CheckoutClient({ data, error }: { data: CheckoutData | null; error: string | null }) {
  const [selected, setSelected] = useState(data?.defaultMethod ?? '')
  const [upgradeError, setUpgradeError] = useState<string | null>(null)
  const model = useMemo(() => (data ? buildCheckoutModel(data, selected) : null), [data, selected])
  const i18n = useMemo(() => (data ? createI18nFor(data.page.locale, data.messages) : null), [data])

  const select = useCallback(
    (method: string) => {
      if (data?.methods.some((m) => m.id === method)) setSelected(method)
    },
    [data],
  )

  // Ready: once, when the hydrated default method is mounted AND the host has answered.
  const ready = useRef({ form: false, settings: false, reported: false, started: false, collector: undefined as MetricsCollector | undefined })
  const maybeReady = useCallback(() => {
    const state = ready.current
    if (state.reported || !state.form || !state.settings || !state.collector) return
    state.reported = true
    performance.mark('prerender-pay:ready')
    state.collector.markReady()
  }, [])
  const onCheckoutReady = useCallback(() => {
    ready.current.form = true
    maybeReady()
  }, [maybeReady])

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, after hydration
  useEffect(() => {
    performance.mark('prerender-pay:hydrated')
    if (!data || ready.current.started) return
    ready.current.started = true
    const collector = createMetricsCollector({ variant: __PRERENDER_PAY_VARIANT__, entry: __PRERENDER_PAY_ENTRY__, page: data.page })
    ready.current.collector = collector
    void (async () => {
      try {
        performance.mark('prerender-pay:handshake:start')
        const result = await createHostAdapter({ variant: __PRERENDER_PAY_VARIANT__, version: __APP_VERSION__ }).connect()
        // The URL wins over the host, as in every variant.
        const settings = assertCompleteSettings(applyUrlSettings(result.settings, data.url))
        performance.mark('prerender-pay:handshake:end')
        collector.setHostStartTime(settings.hostStartTime)
        if (settings.preselectedMethod) select(settings.preselectedMethod)
        document.documentElement.classList.toggle('dark', settings.theme === 'dark')
        ready.current.settings = true
        maybeReady()
      } catch (failure) {
        logger.error('handshake failed', failure)
        setUpgradeError(failure instanceof Error ? failure.message : String(failure))
      }
    })()
  }, [])

  if (error || upgradeError) {
    return (
      <Container maxW="xl" py="6" px="4">
        <Alert.Root data-testid="error">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Prerender Pay</Alert.Title>
            <Alert.Description>{upgradeError ?? error}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      </Container>
    )
  }
  return model && i18n ? (
    <I18nextProvider i18n={i18n}>
      <CheckoutView model={model} methodComponents={methodComponents} onReady={onCheckoutReady} onSelect={select} />
    </I18nextProvider>
  ) : null
}
