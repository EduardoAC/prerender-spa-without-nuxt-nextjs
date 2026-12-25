// Vite plugin: swap client-only SDKs for no-op stubs in the SERVER build only.
//
// Plain Vue has no `<ClientOnly>` for a module that touches `window` when it is
// imported. vite-ssg renders on Node, so importing the real card SDK would
// throw before a single page renders. The client build keeps the real SDK.
import type { Plugin } from 'vite'

export const CLIENT_ONLY_STUBS: Record<string, string> = {
  // src/spa/sdk/card-sdk.ts: touches `window` at import time.
  '/src/spa/sdk/card-sdk.ts': `
export function mountCardField() {
  return { destroy() {} }
}
`,
}

export function clientOnlyStubs(stubs: Record<string, string> = CLIENT_ONLY_STUBS): Plugin {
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
