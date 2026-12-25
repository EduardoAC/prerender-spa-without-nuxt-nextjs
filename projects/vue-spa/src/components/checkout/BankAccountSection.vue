<script setup lang="ts">
import { Card } from '../ui'
import type { CheckoutModel } from './types'

defineProps<{ model: CheckoutModel }>()
</script>

<template>
  <Card.Root data-testid="bank-account" :data-state="model.bankAccount.kind">
    <Card.Header>
      <Card.Title>{{ model.t('bankAccount.title') }}</Card.Title>
      <!--
        Default states: without a session we don't know whether there is a
        saved account. Say "checking", never "no saved bank account", or a
        prerendered page would tell every customer they have none.
      -->
      <Card.Description v-if="model.bankAccount.kind === 'unknown'" aria-busy="true">
        {{ model.t('bankAccount.checking') }}
      </Card.Description>
      <Card.Description v-else-if="model.bankAccount.kind === 'none'">
        {{ model.t('bankAccount.empty') }}. {{ model.t('bankAccount.emptyHint') }}
      </Card.Description>
      <Card.Description v-else>{{ model.bankAccount.label }}</Card.Description>
    </Card.Header>
  </Card.Root>
</template>
