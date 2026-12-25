<script setup lang="ts">
// SSR start-up:
//  server: host + query → page model → player, eligibility (parallel)
//          → payments → the page's locale on @nuxtjs/i18n
//          (plugins/01.checkout.ts) → render the form with live data
//          → Server-Timing
//  browser: monitoring (plugin) → payload → the same locale and its messages
//           (@nuxtjs/i18n) → hydrate → settings handshake → Ready
// Ready waits for both the hydrated default method AND the handshake.
import { computed, onMounted, ref } from 'vue'
import { Container } from 'styled-system/jsx'
import { buildCheckoutModel } from '~/checkout/model'
import { methodComponents } from '~/checkout/methods'
import CheckoutView from '~/components/checkout/CheckoutView.vue'
import { Alert } from '~/components/ui'
import { applyUrlSettings, assertCompleteSettings } from '~/contract/handshake'
import { createMetricsCollector, type MetricsCollector } from '~/contract/metrics'
import { createHostAdapter } from '~/services/host-adapter'
import { createLogger } from '~/services/logger'


const logger = createLogger(__PRERENDER_PAY_VARIANT__)
// Loaded once per request by plugins/01.checkout.ts, which also set the locale.
const { data, error } = useNuxtApp().$checkout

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
  performance.mark('prerender-pay:ready')
  collector.markReady()
}
function onCheckoutReady() {
  formReady = true
  maybeReady()
}

onMounted(async () => {
  performance.mark('prerender-pay:hydrated')
  if (!data.value) return
  collector = createMetricsCollector({ variant: __PRERENDER_PAY_VARIANT__, entry: __PRERENDER_PAY_ENTRY__, page: data.value.page })
  try {
    performance.mark('prerender-pay:handshake:start')
    const result = await createHostAdapter({ variant: __PRERENDER_PAY_VARIANT__, version: __APP_VERSION__ }).connect()
    // The URL wins over the host, as in every variant.
    const settings = assertCompleteSettings(applyUrlSettings(result.settings, data.value.url))
    performance.mark('prerender-pay:handshake:end')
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
        <Alert.Title>Prerender Pay</Alert.Title>
        <Alert.Description>{{ upgradeError ?? error?.message }}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  </Container>
  <CheckoutView v-else-if="model" :model="model" :method-components="methodComponents" @ready="onCheckoutReady" @select="select" />
</template>
