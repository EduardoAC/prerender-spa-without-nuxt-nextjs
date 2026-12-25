<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { type CardField, mountCardField } from '../../sdk/card-sdk'
import { Card, Text } from '../ui'
import AmountForm from './AmountForm.vue'
import type { MethodFormProps } from './types'

defineProps<MethodFormProps>()
const { t } = useI18n()
const emit = defineEmits<{ ready: [] }>()

const fieldElement = ref<HTMLElement | null>(null)
let field: CardField | null = null

// The card SDK only exists in the browser: it is mounted here, after render.
onMounted(() => {
  if (fieldElement.value) field = mountCardField(fieldElement.value)
  emit('ready')
})
onBeforeUnmount(() => field?.destroy())
</script>

<template>
  <AmountForm :method="method" :model="model">
    <Card.Root variant="subtle" data-testid="card-field">
      <Card.Body>
        <div ref="fieldElement">
          <Text textStyle="sm" color="fg.muted">{{ t('card.secure') }}</Text>
        </div>
      </Card.Body>
    </Card.Root>
  </AmountForm>
</template>
