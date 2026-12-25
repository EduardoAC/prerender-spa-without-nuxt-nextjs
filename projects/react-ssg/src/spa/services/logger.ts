import { getMonitor } from './monitoring'

export interface Logger {
  info(message: string, data?: unknown): void
  error(message: string, error?: unknown): void
}

export function createLogger(scope: string): Logger {
  return {
    info(message, data) {
      if (import.meta.env.DEV) console.info(`[${scope}] ${message}`, data ?? '')
    },
    error(message, error) {
      console.error(`[${scope}] ${message}`, error ?? '')
      getMonitor()?.capture(error ?? new Error(message))
    },
  }
}
