import { useEffect } from 'react'
import type { MethodFormProps } from '../checkout/types'
import { AmountForm } from './AmountForm'

export default function InstantTransferForm({ method, model, onReady }: MethodFormProps) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: ready once, on mount
  useEffect(() => onReady?.(), [])
  return <AmountForm method={method} model={model} />
}
