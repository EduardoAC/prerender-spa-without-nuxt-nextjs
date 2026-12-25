<script setup lang="ts">
// SSR start-up:
//  server: host + query → page model → player, eligibility, i18n (parallel)
//          → payments → render the form with live data → Server-Timing
//  browser: monitoring (plugin) → hydrate → settings handshake → Ready
// Ready waits for both the hydrated default method AND the handshake.
import { computed, onMounted, ref } from 'vue'
import { Container } from 'styled-system/jsx'
import { buildCheckoutModel } from '~/checkout/model'
import { type CheckoutData, loadCheckout } from '~/checkout/load'
import { methodComponents } from '~/checkout/methods'
import CheckoutView from '~/components/checkout/CheckoutView.vue'
import { Alert } from '~/components/ui'
import { applyUrlSettings, assertCompleteSettings } from '~/contract/handshake'
import { createMetricsCollector, type MetricsCollector } from '~/contract/metrics'
import { createHostAdapter } from '~/services/host-adapter'
import { createLogger } from '~/services/logger'

const logger = createLogger(__ACME_VARIANT__)
const requestUrl = useRequestURL()
const event = useRequestEvent()
const forwarded = useRequestHeaders(['cookie'])
const apiBase = import.meta.server ? (process.env.API_BASE ?? '') : ''

// Over HTTP to the API (the edge's mock API, with its server-side latency),
// or, standalone, straight to this server's own mock routes.
async function getJson<T>(path: string): Promise<T> {
  if (!apiBase) return (await $fetch(path)) as T
  const response = await fetch(`${apiBase}${path}`, { headers: { ...forwarded, 'x-acme-origin': 'server', accept: 'application/json' } })
  if (!response.ok) throw new Error(`GET ${path} → ${response.status}`)
  return (await response.json()) as T
}

const { data, error } = await useAsyncData<CheckoutData>('checkout', async () => {
  const result = await loadCheckout(requestUrl, getJson)
  if (event) event.context.acmeApiMs = result.apiMs
  return result
})

const selected = ref(data.value?.defaultMethod ?? '')
const model = computed(() => (data.value ? buildCheckoutModel(data.value, selected.value) : null))
const theme = ref(data.value?.url.theme ?? 'light')

useHead({
  htmlAttrs: { lang: data.value?.page.locale ?? 'en', class: computed(() => (theme.value === 'dark' ? 'dark' : '')) },
})

function select(method: string) {
  if (data.value?.methods.some((m) => m.id === method)) selected.value = method
}

// Ready: once, when the hydrated default method is mounted AND the host has answered.
let collector: MetricsCollector | undefined
let formReady = false
let settingsReady = false
let reported = false
const upgradeError = ref<string | null>(null)
function maybeReady() {
  if (reported || !formReady || !settingsReady || !collector) return
  reported = true
  performance.mark('acme:ready')
  collector.markReady()
}
function onCheckoutReady() {
  formReady = true
  maybeReady()
}

onMounted(async () => {
  performance.mark('acme:hydrated')
  if (!data.value) return
  collector = createMetricsCollector({ variant: __ACME_VARIANT__, entry: __ACME_ENTRY__, page: data.value.page })
  try {
    performance.mark('acme:handshake:start')
    const result = await createHostAdapter({ variant: __ACME_VARIANT__, version: __APP_VERSION__ }).connect()
    // The URL wins over the host, as in every variant.
    const settings = assertCompleteSettings(applyUrlSettings(result.settings, data.value.url))
    performance.mark('acme:handshake:end')
    collector.setHostStartTime(settings.hostStartTime)
    if (settings.preselectedMethod) select(settings.preselectedMethod)
    theme.value = settings.theme
    settingsReady = true
    maybeReady()
  } catch (failure) {
    logger.error('handshake failed', failure)
    upgradeError.value = failure instanceof Error ? failure.message : String(failure)
  }
})
</script>

<template>
  <Container v-if="error || upgradeError" maxW="xl" py="6" px="4">
    <Alert.Root data-testid="error">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Acme Pay</Alert.Title>
        <Alert.Description>{{ upgradeError ?? error?.message }}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  </Container>
  <CheckoutView v-else-if="model" :model="model" :method-components="methodComponents" @ready="onCheckoutReady" @select="select" />
</template>
