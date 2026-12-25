<script setup lang="ts">
import { computed } from 'vue'
import { Container, Stack } from 'styled-system/jsx'
import BankAccountSection from './BankAccountSection.vue'
import CheckoutHeader from './CheckoutHeader.vue'
import MethodPicker from './MethodPicker.vue'
import PlayerCard from './PlayerCard.vue'
import type { CheckoutModel, MethodComponents } from './types'

const props = defineProps<{ model: CheckoutModel; methodComponents: MethodComponents }>()
const emit = defineEmits<{ ready: []; select: [method: string] }>()

const selected = computed(() => props.model.methods.find((m) => m.id === props.model.selected) ?? null)
const methodForm = computed(() => (selected.value ? props.methodComponents[selected.value.id] : undefined))

/** Ready = the DEFAULT method's form is mounted with its handlers attached. */
function onMethodReady(id: string) {
  if (id === props.model.defaultMethod) emit('ready')
}
</script>

<template>
  <Container maxW="xl" py="6" px="4">
    <Stack gap="6" data-testid="checkout" :data-journey="model.journey">
      <CheckoutHeader :model="model" />
      <PlayerCard :model="model" />
      <BankAccountSection v-if="model.journey === 'withdrawal'" :model="model" />
      <MethodPicker :model="model" @select="emit('select', $event)" />
      <component
        :is="methodForm"
        v-if="methodForm && selected"
        :key="selected.id"
        :method="selected"
        :model="model"
        @ready="onMethodReady(selected.id)"
      />
    </Stack>
  </Container>
</template>
