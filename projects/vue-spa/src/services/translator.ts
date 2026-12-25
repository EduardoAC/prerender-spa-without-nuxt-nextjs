import type { Messages } from './api'

export type Translate = (key: string, vars?: Record<string, string | number>) => string

/** `t('amount.helper', { min: 'R$ 5,00' })` → "Entre R$ 5,00 e …". Falls back to the key. */
export function createTranslator(messages: Messages | null): Translate {
  return (key, vars) => {
    const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages ?? {})
    if (typeof value !== 'string') return key
    return value.replace(/\{(\w+)\}/g, (_, name: string) => String(vars?.[name] ?? `{${name}}`))
  }
}

export function createMoneyFormatter(locale: string, currency: string): (amount: number) => string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency })
  return (amount) => format.format(amount)
}
