import { useLayoutEffect, useRef, useState } from 'react'
import { Container } from 'styled-system/jsx'
import { useCheckoutModel } from '@/checkout/model'
import { CheckoutView } from '@/components/checkout/CheckoutView'
import { Alert } from '@/components/ui'
import { mark } from '@/startup/chain'
import { useAppState, useAppStore } from '@/stores/store'
import { eagerMethods } from './eager-methods'

// The same CheckoutView as the SPA, with every method imported eagerly. No
// skeleton and no hidden wrapper: the build render IS the first paint, and the
// live render after the upgrade draws the same markup with live data.
export function CheckoutPage({ onReady }: { onReady?: () => void }) {
  const store = useAppStore()
  const { payments } = useAppState()
  const model = useCheckoutModel()

  // Ready is tied to the live mount, not to state: the restored state already
  // says "resolved", so waiting for a loading → resolved change would never
  // fire. The client mounts once, after the upgrade, so this runs once.
  // (renderToString runs no effects, so the build never reports Ready.)
  const [mounted, setMounted] = useState(false)
  const reported = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires once, when the default method has mounted
  useLayoutEffect(() => {
    if (!mounted || reported.current) return
    reported.current = true
    mark('ready')
    onReady?.()
  }, [mounted])

  if (payments.status === 'error') {
    return (
      <Container maxW="xl" py="6" px="4">
        <Alert.Root data-testid="error">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Prerender Pay</Alert.Title>
            <Alert.Description>{payments.error}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      </Container>
    )
  }
  return model ? <CheckoutView model={model} methodComponents={eagerMethods} onReady={() => setMounted(true)} onSelect={store.select} /> : null
}
