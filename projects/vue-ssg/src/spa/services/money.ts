/** Currency formatting stays on Intl, outside the i18n library: `formatMoney(5)` → "R$ 5,00". */
export function createMoneyFormatter(locale: string, currency: string): (amount: number) => string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency })
  return (amount) => format.format(amount)
}
