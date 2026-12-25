<script setup lang="ts">
import { inject, nextTick } from 'vue'
import { Box, Container } from 'styled-system/jsx'
import { useCheckoutModel } from '@/checkout/model'
import CheckoutView from '@/components/checkout/CheckoutView.vue'
import { Alert } from '@/components/ui'
import { mark } from '@/startup/chain'
import { usePaymentsStore } from '@/stores/payments'
import { eagerMethods } from './eager-methods'
import { READY } from './keys'

// The same CheckoutView as the SPA, with every method imported eagerly. No
// skeleton and no hidden wrapper: the build render IS the first paint, and
// the live render after the upgrade draws the same markup with live data.
//
// Until Ready, the prerendered form looks like the form but nothing in it
// works: no listeners are attached, and a submit would send a plain GET that
// drops the page's settings. So the build render wraps it in a disabled
// fieldset: every control is inert, Park UI's own disabled styles apply, and
// aria-busy tells assistive technology it's still loading. The live render
// draws the same fieldset, enabled, so nothing moves when it replaces it.
const prerendering = import.meta.env.SSR
const payments = usePaymentsStore()
const model = useCheckoutModel()
const onReady = inject(READY, () => {})

// Ready is tied to the live mount, not to store state: the restored state
// already says "resolved", so waiting for a loading → resolved change would
// never fire. Mount happens once, after the upgrade, so this runs once.
let reported = false
async function onCheckoutReady() {
  if (reported) return
  reported = true
  await nextTick()
  mark('ready')
  onReady()
}
</script>

<template>
  <Container v-if="payments.status === 'error'" maxW="xl" py="6" px="4">
    <Alert.Root data-testid="error">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Prerender Pay</Alert.Title>
        <Alert.Description>{{ payments.error }}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  </Container>
  <Box v-else-if="model" as="fieldset" minW="0" :disabled="prerendering || undefined" :aria-busy="prerendering || undefined" data-testid="checkout-fieldset">
    <CheckoutView :model="model" :method-components="eagerMethods" @ready="onCheckoutReady" @select="payments.select" />
  </Box>
</template>
