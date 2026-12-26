import type { MouseEvent } from 'react'
import { HStack } from 'styled-system/jsx'
import { Button, Text } from '@/components/ui'
import { hrefFor, type Page, type PageInfo } from '@/lib/route'

export interface SiteNavProps {
  pages: PageInfo[]
  current: Page
  /**
   * A run is in progress. The links stay put but don't navigate: leaving the race
   * hides its frames, and a hidden frame doesn't paint, so its timings would be lost.
   */
  busy: boolean
}

/** The same header on every page: the site's name, home, then one link per experiment. */
export function SiteNav({ pages, current, busy }: SiteNavProps) {
  const hold = (event: MouseEvent) => busy && event.preventDefault()
  return (
    <HStack as="header" gap="4" justify="space-between" flexWrap="wrap" data-testid="site-nav">
      <Button asChild variant="plain" size="sm" px="0">
        <a href={hrefFor('home')} onClick={hold} aria-disabled={busy || undefined}>
          Prerender Pay checkout, six ways
        </a>
      </Button>
      <HStack as="nav" aria-label="Experiments" gap="1" flexWrap="wrap">
        {pages
          .filter((p) => p.page !== 'home')
          .map((p) => {
            const here = p.page === current
            return (
              <Button key={p.page} asChild size="sm" variant={here ? 'subtle' : 'plain'}>
                <a href={hrefFor(p.page)} aria-current={here ? 'page' : undefined} aria-disabled={busy || undefined} onClick={hold} data-testid={`nav-${p.page}`}>
                  {p.nav}
                </a>
              </Button>
            )
          })}
        {busy && (
          <Text textStyle="xs" color="fg.muted" data-testid="nav-busy">
            Running: the pages open once it's done.
          </Text>
        )}
      </HStack>
    </HStack>
  )
}
