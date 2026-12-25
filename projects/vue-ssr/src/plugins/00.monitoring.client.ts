// Error monitoring first: before hydration, with the one shared config.
import { MONITORING_CONFIG, startMonitoring } from '~/services/monitoring'

export default defineNuxtPlugin({
  name: 'acme-monitoring',
  enforce: 'pre',
  setup() {
    performance.mark('acme:bootstrap')
    startMonitoring(MONITORING_CONFIG)
  },
})
