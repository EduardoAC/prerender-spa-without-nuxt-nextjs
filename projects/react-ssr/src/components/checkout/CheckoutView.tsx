import { Suspense } from 'react'
import { Container, Stack } from 'styled-system/jsx'
import { BankAccountSection } from './BankAccountSection'
import { CheckoutHeader } from './CheckoutHeader'
import { MethodPicker } from './MethodPicker'
import { PlayerCard } from './PlayerCard'
import type { CheckoutModel, MethodComponents } from './types'

export interface CheckoutViewProps {
  model: CheckoutModel
  methodComponents: MethodComponents
  /** Ready = the DEFAULT method's form is mounted with its handlers attached. */
  onReady?: () => void
  onSelect: (method: string) => void
}

export function CheckoutView({ model, methodComponents, onReady, onSelect }: CheckoutViewProps) {
  const selected = model.methods.find((m) => m.id === model.selected) ?? null
  const MethodForm = selected ? methodComponents[selected.id] : undefined
  const onMethodReady = () => {
    if (selected?.id === model.defaultMethod) onReady?.()
  }
  return (
    <Container maxW="xl" py="6" px="4">
      <Stack gap="6" data-testid="checkout" data-journey={model.journey}>
        <CheckoutHeader model={model} />
        <PlayerCard model={model} />
        {model.journey === 'withdrawal' && <BankAccountSection model={model} />}
        <MethodPicker model={model} onSelect={onSelect} />
        {MethodForm && selected && (
          // A lazy method renders nothing until its chunk arrives, like Vue's async components.
          <Suspense fallback={null}>
            <MethodForm key={selected.id} method={selected} model={model} onReady={onMethodReady} />
          </Suspense>
        )}
      </Stack>
    </Container>
  )
}
