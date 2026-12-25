<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Box, Container } from 'styled-system/jsx'
import { useCheckoutModel } from '@/checkout/model'
import CheckoutSkeleton from '@/components/checkout/CheckoutSkeleton.vue'
import CheckoutView from '@/components/checkout/CheckoutView.vue'
import { Alert } from '@/components/ui'
import { lazyMethods } from '@/methods/lazy'
import { mark } from '@/startup/chain'
import { usePaymentsStore } from '@/stores/payments'

const props = defineProps<{ onReady: () => void }>()

const payments = usePaymentsStore()
const model = useCheckoutModel()
const revealed = ref(false)

// Step 7: the default method has mounted. Remove the skeleton and reveal the
// form in the same frame, then report Ready.
async function onCheckoutReady() {
  if (revealed.value) return
  revealed.value = true
  await nextTick()
  mark('ready')
  props.onReady()
}
</script>

<template>
  <CheckoutSkeleton v-if="!revealed && payments.status !== 'error'" />
  <Container v-if="payments.status === 'error'" maxW="xl" py="6" px="4">
    <Alert.Root data-testid="error">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Prerender Pay</Alert.Title>
        <Alert.Description>{{ payments.error }}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  </Container>
  <!-- Step 5: the checkout renders hidden under the skeleton, which requests the method chunk (step 6). -->
  <Box v-if="model" :hidden="!revealed">
    <CheckoutView :model="model" :method-components="lazyMethods" @ready="onCheckoutReady" @select="payments.select" />
  </Box>
</template>
