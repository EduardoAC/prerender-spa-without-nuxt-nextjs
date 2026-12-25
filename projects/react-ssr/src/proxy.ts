// Next.js 16 proxy (formerly middleware). The root layout sets <html lang> and
// the theme class, and layouts don't receive the query string, so the query is
// forwarded to them as a request header.
import { type NextRequest, NextResponse } from 'next/server'

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set('x-prerender-pay-search', request.nextUrl.search)
  return NextResponse.next({ request: { headers } })
}

export const config = { matcher: ['/((?!_next/|api/|i18n/|build-report\\.json).*)'] }
