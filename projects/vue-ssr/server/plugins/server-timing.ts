// Server-Timing on every rendered page: `api` is the time spent waiting for
// player, eligibility and i18n, `render` is the whole server time for the page.
// The showcase reads `render` as the SSR server time.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    event.context.prerenderPayStart = performance.now()
  })
  nitroApp.hooks.hook('render:response', (response, { event }) => {
    const started = event.context.prerenderPayStart as number | undefined
    if (started == null) return
    const parts = [`render;dur=${(performance.now() - started).toFixed(1)}`]
    const api = event.context.prerenderPayApiMs as number | undefined
    if (api != null) parts.push(`api;dur=${api.toFixed(1)}`)
    response.headers = { ...response.headers, 'server-timing': parts.join(', ') }
  })
})
