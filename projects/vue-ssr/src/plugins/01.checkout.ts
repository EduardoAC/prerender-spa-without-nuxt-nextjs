// The checkout's data and its locale, once per request.
//
//  server:  host + query → page model → player and eligibility (one parallel
//           group) → payments. Then the page's locale is set on this
//           request's vue-i18n instance, which @nuxtjs/i18n creates per
//           request (a shared one would leak one request's locale into
//           another rendered at the same time), with its messages from
//           i18n/locales/{locale}.json, before anything renders.
//  browser: the same data from the Nuxt payload (no API calls), and the same
//           locale, set before hydration. The module has already loaded its
//           messages (one request, to its cached messages route), so the first
//           client render matches the server's text.
import type { Locale } from 'vue-i18n'
import { type CheckoutData, loadCheckout } from '~/checkout/load'

export default defineNuxtPlugin({
  name: 'prerender-pay-checkout',
  dependsOn: ['i18n:plugin', 'i18n:plugin:route-locale-detect'],
  async setup(nuxtApp) {
    const requestUrl = useRequestURL()
    const event = useRequestEvent()
    const forwarded = useRequestHeaders(['cookie'])
    const apiBase = import.meta.server ? (process.env.API_BASE ?? '') : ''

    // Over HTTP to the API (the edge's mock API, with its server-side latency),
    // or, standalone, straight to this server's own mock routes.
    async function getJson<T>(path: string): Promise<T> {
      if (!apiBase) return (await $fetch(path)) as T
      const response = await fetch(`${apiBase}${path}`, { headers: { ...forwarded, 'x-prerender-pay-origin': 'server', accept: 'application/json' } })
      if (!response.ok) throw new Error(`GET ${path} → ${response.status}`)
      return (await response.json()) as T
    }

    const { data, error } = await useAsyncData<CheckoutData>('checkout', async () => {
      const result = await loadCheckout(requestUrl, getJson)
      if (event) event.context.prerenderPayApiMs = result.apiMs
      return result
    })

    if (data.value) await nuxtApp.$i18n.setLocale(data.value.page.locale as Locale)
    return { provide: { checkout: { data, error } } }
  },
})
