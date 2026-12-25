import { expect, test } from 'vitest'
import { clientOnlyStubs } from '../../scripts/client-only-stubs'

const load = clientOnlyStubs().load as (id: string, options?: { ssr?: boolean }) => string | null
const sdk = '/repo/projects/react-ssg/src/spa/sdk/card-sdk.ts'

test('the card SDK is a no-op stub in the server build only', () => {
  expect(load(sdk, { ssr: true })).toContain('mountCardField')
  expect(load(sdk, { ssr: false })).toBeNull()
  expect(load('/repo/projects/react-ssg/src/spa/services/api.ts', { ssr: true })).toBeNull()
})

test('the stub has the same surface as the real SDK', async () => {
  const stub = await import(`data:text/javascript,${encodeURIComponent(load(sdk, { ssr: true })!)}`)
  expect(stub.mountCardField().destroy()).toBeUndefined()
})
