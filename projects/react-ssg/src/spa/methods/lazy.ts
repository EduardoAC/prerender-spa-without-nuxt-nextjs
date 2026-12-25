import { type ComponentType, createElement, useEffect, useState } from 'react'
import type { MethodComponents, MethodFormProps } from '@/components/checkout/types'

type MethodModule = { default: ComponentType<MethodFormProps> }

/**
 * A method form loaded as its own chunk, WITHOUT suspending: it renders
 * nothing until the chunk has arrived, then the form. That's what the Vue
 * SPA's `defineAsyncComponent` does. `React.lazy` would suspend instead, and
 * React 19 throttles the reveal of a suspended boundary (about 300 ms), which
 * would add a React-only delay to Ready and make the comparison unfair.
 */
function chunk(load: () => Promise<MethodModule>): ComponentType<MethodFormProps> {
  let loaded: ComponentType<MethodFormProps> | null = null
  return function MethodChunk(props: MethodFormProps) {
    const [Form, setForm] = useState(() => loaded)
    useEffect(() => {
      if (Form) return
      let live = true
      void load().then((module) => {
        loaded = module.default
        if (live) setForm(() => module.default)
      })
      return () => {
        live = false
      }
    }, [Form])
    return Form ? createElement(Form, props) : null
  }
}

/**
 * Start-up chain step 6: each enabled method is its own chunk. A chunk is
 * requested only when its form renders, which is after the live calls and
 * payments resolution: one more round trip before Ready. Dynamic loading saves
 * bytes, but it serialises start-up.
 *
 * (The prerender entry can't use this map: a build-time render doesn't wait
 * for chunks. It imports every method eagerly instead.)
 */
export const lazyMethods: MethodComponents = {
  'instant-transfer': chunk(() => import('@/components/methods/InstantTransferForm')),
  card: chunk(() => import('@/components/methods/CardForm')),
  'e-wallet': chunk(() => import('@/components/methods/EWalletForm')),
  'bank-transfer': chunk(() => import('@/components/methods/BankTransferForm')),
}
