import '../index.css'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import type { ReactNode } from 'react'
import { parseUrlSettings } from '@/contract/handshake'
import { resolvePageModelOrDefault } from '@/contract/page-model'
import { MARKETS } from '@/checkout/markets'

export const metadata: Metadata = {
  title: 'Prerender Pay checkout',
  // Only <meta name="author">: no visible links inside the measured checkout.
  authors: [{ name: 'Eduardo Aparicio Cardenes' }],
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const requestHeaders = await headers()
  const search = requestHeaders.get('x-prerender-pay-search') ?? ''
  const page = resolvePageModelOrDefault({ host: requestHeaders.get('host') ?? '', pathname: '/', search }, MARKETS)
  const theme = parseUrlSettings(search).theme
  return (
    // The client changes the class if the host asks for another theme, after hydration.
    <html lang={page.locale} className={theme === 'dark' ? 'dark' : undefined} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
