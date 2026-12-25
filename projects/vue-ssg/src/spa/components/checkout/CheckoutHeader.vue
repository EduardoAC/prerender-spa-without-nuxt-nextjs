<script setup lang="ts">
import { HStack, Stack } from 'styled-system/jsx'
import { useI18n } from 'vue-i18n'
import { Badge, Heading, Text } from '../ui'
import type { CheckoutModel } from './types'

defineProps<{ model: CheckoutModel }>()
const { t } = useI18n()
</script>

<template>
  <Stack gap="2">
    <HStack justify="space-between" gap="2">
      <Text textStyle="sm" fontWeight="semibold" color="fg.muted">{{ t('brand') }}</Text>
      <HStack gap="2">
        <Badge variant="outline">{{ t(`market.${model.market}`) }}</Badge>
        <Badge>{{ model.locale }}</Badge>
      </HStack>
    </HStack>
    <Heading as="h1" textStyle="2xl">{{ t(`title.${model.journey}`) }}</Heading>
  </Stack>
</template>
