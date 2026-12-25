// Turbopack loader: swap client-only SDKs for no-op stubs in the SERVER build only
// (next.config.ts applies it with `condition: { not: 'browser' }`).
//
// Next.js doesn't remove this problem: a module that touches `window` when it's
// imported breaks server rendering in any framework. Next's own answers are
// `next/dynamic` with `ssr: false` and moving the import into an effect. Here the
// SDK file is shared, unchanged, with the SPA, so it's stubbed for the server the
// same way the prerender wrapper does it. The browser keeps the real SDK.
const STUB = 'export function mountCardField() { return { destroy() {} } }\n'

module.exports = function clientOnlyStub() {
  return STUB
}
module.exports.STUB = STUB
