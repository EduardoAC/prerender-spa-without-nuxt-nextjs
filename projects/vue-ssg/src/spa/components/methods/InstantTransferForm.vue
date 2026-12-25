<script setup lang="ts">
import { onMounted } from 'vue'
import AmountForm from './AmountForm.vue'
import type { MethodFormProps } from './types'

defineProps<MethodFormProps>()
const emit = defineEmits<{ ready: [] }>()

onMounted(() => emit('ready'))
</script>

<template>
  <AmountForm :method="method" :model="model" />
</template>
