<script setup lang="ts">
import { Stack } from 'styled-system/jsx'
import { useI18n } from 'vue-i18n'
import { Card, Skeleton } from '../ui'
import type { CheckoutModel } from './types'

defineProps<{ model: CheckoutModel }>()
const { t } = useI18n()
</script>

<template>
  <Card.Root data-testid="player-card" :data-state="model.player ? 'live' : 'placeholder'">
    <Card.Header>
      <template v-if="model.player">
        <Card.Title>{{ model.player.name }}</Card.Title>
        <Card.Description>
          {{ t('player.balance') }}: {{ model.formatMoney(model.player.balance) }}
        </Card.Description>
      </template>
      <!-- Neutral, session-dependent placeholder: never a made-up player. -->
      <Stack v-else gap="2" aria-busy="true" :aria-label="t('player.placeholder')">
        <Skeleton height="6" width="40" />
        <Skeleton height="5" width="56" />
      </Stack>
    </Card.Header>
  </Card.Root>
</template>
