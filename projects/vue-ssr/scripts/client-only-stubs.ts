// Vite plugin: swap client-only SDKs for no-op stubs in the SERVER build only.
//
// Nuxt doesn't remove this problem: a module that touches `window` when it's
// imported breaks server rendering in any framework. Nuxt's own answers are
// `.client` files, `<ClientOnly>` and `import.meta.client` guards. Here the SDK
// file is shared, unchanged, with the SPA, so it's stubbed for the server the
// same way the vite-ssg wrapper does it. The client keeps the real SDK.
import type { Plugin } from 'vite'

const STUBS: Record<string, string> = {
  '/src/sdk/card-sdk.ts': 'export function mountCardField() { return { destroy() {} } }\n',
}

export function clientOnlyStubs(stubs: Record<string, string> = STUBS): Plugin {
  return {
    name: 'prerender-pay-client-only-stubs',
    enforce: 'pre',
    load(id, options) {
      if (!options?.ssr) return null
      const path = id.split('?')[0]!.replace(/\\/g, '/')
      const match = Object.keys(stubs).find((suffix) => path.endsWith(suffix))
      return match ? stubs[match] : null
    },
  }
}
