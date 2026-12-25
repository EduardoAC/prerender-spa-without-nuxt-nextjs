<script setup lang="ts">
import { computed, ref } from 'vue'
import { Stack } from 'styled-system/jsx'
import { useI18n } from 'vue-i18n'
import type { CheckoutMethod, CheckoutModel } from '../checkout/types'
import { Alert, Button, Field, Input } from '../ui'

const props = defineProps<{ method: CheckoutMethod; model: CheckoutModel }>()
const { t } = useI18n()

const amount = ref('')
const touched = ref(false)
const sent = ref<string | null>(null)

const value = computed(() => Number(amount.value.replace(',', '.')))
const invalid = computed(
  () => touched.value && (!amount.value || !Number.isFinite(value.value) || value.value < props.method.min || value.value > props.method.max),
)

function onInput(event: Event) {
  amount.value = (event.target as HTMLInputElement).value
  sent.value = null
}

function submit() {
  touched.value = true
  if (invalid.value) return
  // Demo only: no payment is made.
  sent.value = props.model.formatMoney(value.value)
}
</script>

<template>
  <form novalidate :data-testid="`form-${method.id}`" @submit.prevent="submit">
    <Stack gap="5">
      <slot />
      <Field.Root :invalid="invalid">
        <Field.Label>{{ t('amount.label') }} ({{ model.currency }})</Field.Label>
        <Input name="amount" inputmode="decimal" autocomplete="off" :value="amount" @input="onInput" />
        <Field.HelperText>
          {{ t('amount.helper', { min: model.formatMoney(method.min), max: model.formatMoney(method.max) }) }}
        </Field.HelperText>
      </Field.Root>
      <Button type="submit" size="lg" width="full" data-testid="submit">{{ t(`submit.${model.journey}`) }}</Button>
      <Alert.Root v-if="sent" data-testid="sent">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{{ t('status.sent') }}</Alert.Title>
          <Alert.Description>{{ sent }}</Alert.Description>
        </Alert.Content>
      </Alert.Root>
    </Stack>
  </form>
</template>
