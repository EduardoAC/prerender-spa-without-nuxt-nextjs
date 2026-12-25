// Runs before the app's own code in the browser: error monitoring first, with
// the one shared config, as in every variant.
import { MONITORING_CONFIG, startMonitoring } from '@/services/monitoring'

performance.mark('prerender-pay:bootstrap')
startMonitoring(MONITORING_CONFIG)
