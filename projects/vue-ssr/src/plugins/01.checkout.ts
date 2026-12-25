// The checkout's data and its vue-i18n instance, once per request.
//
//  server:  host + query → page model → player, eligibility, translations (one
//           parallel group) → payments. Then a NEW vue-i18n instance from
//           those translations, installed before anything renders. One
//           instance per request: a shared one would leak one request's
//           locale into another rendered at the same time.
//  browser: the same data from the Nuxt payload (no second request, so no
//           browser call for /i18n/), and a new instance from the same
//           messages, installed before hydration, so it matches the HTML.
//
// A plugin rather than @nuxtjs/i18n: the locale comes from the query string,
// resolved by the page model, not from the route.
import { type CheckoutData, loadCheckout } from '~/checkout/load'
import { createI18nFor } from '~/services/i18n'

export default defineNuxtPlugin({
  name: 'acme-checkout',
  async setup(nuxtApp) {
    const requestUrl = useRequestURL()
    const event = useRequestEvent()
    const forwarded = useRequestHeaders(['cookie'])
    const apiBase = import.meta.server ? (process.env.API_BASE ?? '') : ''

    // Over HTTP to the API (the edge's mock API, with its server-side latency),
    // or, standalone, straight to this server's own mock routes.
    async function getJson<T>(path: string): Promise<T> {
      if (!apiBase) return (await $fetch(path)) as T
      const response = await fetch(`${apiBase}${path}`, { headers: { ...forwarded, 'x-acme-origin': 'server', accept: 'application/json' } })
      if (!response.ok) throw new Error(`GET ${path} → ${response.status}`)
      return (await response.json()) as T
    }

    const { data, error } = await useAsyncData<CheckoutData>('checkout', async () => {
      const result = await loadCheckout(requestUrl, getJson)
      if (event) event.context.acmeApiMs = result.apiMs
      return result
    })

    if (data.value) nuxtApp.vueApp.use(createI18nFor(data.value.page.locale, data.value.messages))
    return { provide: { checkout: { data, error } } }
  },
})
