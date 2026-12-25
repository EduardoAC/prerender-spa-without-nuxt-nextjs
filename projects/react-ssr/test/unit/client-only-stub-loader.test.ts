import { createRequire } from 'node:module'
import { describe, expect, test } from 'vitest'

const require = createRequire(import.meta.url)
const loader = require('../../scripts/client-only-stub-loader.cjs') as (() => string) & { STUB: string }

describe('client-only stub loader (server build only)', () => {
  test('replaces the card SDK with a module that never touches window', async () => {
    const source = loader()
    expect(source).toBe(loader.STUB)
    expect(source).not.toContain('window')
    const stub = (await import(`data:text/javascript,${encodeURIComponent(source)}`)) as { mountCardField(): { destroy(): void } }
    expect(() => stub.mountCardField().destroy()).not.toThrow()
  })

  test('next.config.ts applies it outside the browser only, to the shared SDK file', async () => {
    const { readFileSync } = await import('node:fs')
    const config = readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8')
    expect(config).toMatch(/not: 'browser'/)
    expect(config).toContain('client-only-stub-loader.cjs')
  })
})
