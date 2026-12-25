// A pretend third-party card SDK (the kind that renders secure card fields).
// Like many real ones, it touches `window` the moment it is imported. That is
// fine in a browser, and it breaks any build-time or server render: the
// prerender build swaps this module for a no-op stub (see the SSG projects).

interface CardSdkGlobal {
  version: string
  fields: number
}

const sdk: CardSdkGlobal = ((window as unknown as { __prerenderPayCardSdk?: CardSdkGlobal }).__prerenderPayCardSdk ??= {
  version: '3.1.0',
  fields: 0,
})

export interface CardField {
  destroy(): void
}

/** Mount the secure card field into `element`. */
export function mountCardField(element: HTMLElement): CardField {
  sdk.fields += 1
  element.dataset.cardSdk = `mounted@${sdk.version}`
  return {
    destroy() {
      sdk.fields -= 1
      delete element.dataset.cardSdk
    },
  }
}
