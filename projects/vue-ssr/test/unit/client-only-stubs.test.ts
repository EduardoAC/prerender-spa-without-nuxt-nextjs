import { expect, test } from 'vitest'
import { clientOnlyStubs } from '../../scripts/client-only-stubs'

const load = clientOnlyStubs().load as (id: string, options?: { ssr?: boolean }) => string | null

test('the card SDK is stubbed in the server build only', () => {
  expect(load('/x/projects/vue-ssr/src/sdk/card-sdk.ts', { ssr: true })).toContain('mountCardField')
  expect(load('/x/projects/vue-ssr/src/sdk/card-sdk.ts', { ssr: false })).toBeNull()
})
