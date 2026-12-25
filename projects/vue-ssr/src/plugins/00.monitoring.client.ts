// Error monitoring first: before hydration, with the one shared config.
import { MONITORING_CONFIG, startMonitoring } from '~/services/monitoring'

export default defineNuxtPlugin({
  name: 'prerender-pay-monitoring',
  enforce: 'pre',
  setup() {
    performance.mark('prerender-pay:bootstrap')
    startMonitoring(MONITORING_CONFIG)
  },
})
