<script setup lang="ts">
import { Stack } from 'styled-system/jsx'
import { RadioCardGroup, Text } from '../ui'
import type { CheckoutModel } from './types'

const props = defineProps<{ model: CheckoutModel }>()
const emit = defineEmits<{ select: [method: string] }>()

// Controlled by the model: the selected method lives in the store.
const radioGroup = RadioCardGroup.useRadioGroup(
  () => ({ modelValue: props.model.selected, orientation: 'vertical' as const, name: 'method' }),
  (event: string, value?: unknown) => {
    if (event === 'update:modelValue' && typeof value === 'string') emit('select', value)
  },
)
</script>

<template>
  <RadioCardGroup.RootProvider :value="radioGroup" data-testid="method-picker">
    <RadioCardGroup.Label>{{ model.t('methods.label') }}</RadioCardGroup.Label>
    <RadioCardGroup.Item
      v-for="method in model.methods"
      :key="method.id"
      :value="method.id"
      :data-testid="`method-${method.id}`"
    >
      <Stack gap="0.5" flex="1">
        <RadioCardGroup.ItemText>{{ model.t(`methods.${method.id}`) }}</RadioCardGroup.ItemText>
        <Text textStyle="sm" color="fg.muted">{{ model.t(`hints.${method.id}`) }}</Text>
      </Stack>
      <RadioCardGroup.ItemControl />
      <RadioCardGroup.ItemHiddenInput />
    </RadioCardGroup.Item>
  </RadioCardGroup.RootProvider>
</template>
