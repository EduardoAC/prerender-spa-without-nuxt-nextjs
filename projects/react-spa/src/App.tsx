import { useLayoutEffect, useRef, useState } from 'react'
import { Box, Container } from 'styled-system/jsx'
import { useCheckoutModel } from '@/checkout/model'
import { CheckoutSkeleton } from '@/components/checkout/CheckoutSkeleton'
import { CheckoutView } from '@/components/checkout/CheckoutView'
import { Alert } from '@/components/ui'
import { lazyMethods } from '@/methods/lazy'
import { mark } from '@/startup/chain'
import { useAppState, useAppStore } from '@/stores/store'

export function App({ onReady }: { onReady: () => void }) {
  const store = useAppStore()
  const { payments } = useAppState()
  const model = useCheckoutModel()
  const [revealed, setRevealed] = useState(false)
  const reported = useRef(false)

  // Step 7: the default method has mounted. Remove the skeleton and reveal the
  // form in the same commit, then report Ready once that commit is in the DOM.
  const onCheckoutReady = () => setRevealed(true)
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires once, when revealed
  useLayoutEffect(() => {
    if (!revealed || reported.current) return
    reported.current = true
    mark('ready')
    onReady()
  }, [revealed])

  return (
    <>
      {!revealed && payments.status !== 'error' && <CheckoutSkeleton />}
      {payments.status === 'error' && (
        <Container maxW="xl" py="6" px="4">
          <Alert.Root data-testid="error">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Acme Pay</Alert.Title>
              <Alert.Description>{payments.error}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
        </Container>
      )}
      {/* Step 5: the checkout renders hidden under the skeleton, which requests the method chunk (step 6). */}
      {model && (
        <Box hidden={!revealed}>
          <CheckoutView model={model} methodComponents={lazyMethods} onReady={onCheckoutReady} onSelect={store.select} />
        </Box>
      )}
    </>
  )
}
