import { Grid, Stack } from 'styled-system/jsx'
import { Text } from '@/components/ui'
import { describeThreshold, RATING_LABEL, rate } from '@/lib/vitals'

/** The metrics a tile shows, in order: load timings first, then responsiveness and stability. */
export const TILES = [
  { key: 'ttfb', label: 'TTFB', title: 'Time to First Byte: when the first byte of the page arrived' },
  { key: 'fcp', label: 'FCP', title: 'First Contentful Paint: when anything was first painted' },
  { key: 'lcp', label: 'LCP', title: 'Largest Contentful Paint: when the main content was painted' },
  { key: 'ready', label: 'Ready', title: "Ready, this demo's own mark: the form is usable, with live data and its handlers attached" },
  { key: 'tbt', label: 'TBT', title: 'Total Blocking Time from FCP to Ready: a lab metric, telling most with the CPU slowed down' },
  { key: 'inp', label: 'INP', title: 'Interaction to Next Paint: appears once you interact with the checkout' },
  { key: 'cls', label: 'CLS', title: 'Cumulative Layout Shift: how much the page moved' },
  { key: 'gap', label: 'LCP → Ready', title: 'How long the checkout was on screen before it could be used' },
] as const

export type TileKey = (typeof TILES)[number]['key']
export type TileValues = Record<TileKey, number | null | undefined>

/** undefined: not known yet. null: measured, but not reported (a hidden tab, or no interaction yet for INP). */
const format = (key: TileKey, value: number | null | undefined) => {
  if (value === undefined) return '…'
  if (value === null) return 'n/a'
  return key === 'cls' ? value.toFixed(2) : `${Math.round(value)} ms`
}

/**
 * A number card per metric, coloured by its Web Vitals rating: green good,
 * amber needs improvement, red poor. Ready and the gap have no threshold and
 * stay neutral. The rating is in each card's tooltip, so colour isn't the only cue.
 */
export function MetricTiles({ values, columns = 'card' }: { values: TileValues; columns?: 'card' | 'row' }) {
  return (
    <Grid columns={columns === 'card' ? { base: 4, md: 2, lg: 4 } : { base: 4, lg: 8 }} gap="1.5" data-testid="metrics">
      {TILES.map((tile) => {
        const value = values[tile.key]
        const rating = rate(tile.key, value)
        const threshold = describeThreshold(tile.key)
        const title = [tile.title, rating && `${RATING_LABEL[rating]} (${threshold})`].filter(Boolean).join('. ')
        return (
          <Stack
            key={tile.key}
            gap="0"
            minW="0"
            px="1.5"
            py="1"
            borderRadius="l2"
            bg={rating === 'good' ? 'green.3' : rating === 'needs-improvement' ? 'amber.3' : rating === 'poor' ? 'red.3' : 'gray.3'}
            title={title}
            data-rating={rating ?? 'none'}
            data-tile={tile.key}
          >
            <Text textStyle="xs" color="fg.muted" truncate>
              {tile.label}
            </Text>
            <Text
              // Four tiles share a narrow card at lg: there a four-digit value needs the smaller size.
              textStyle={columns === 'card' ? { base: 'sm', lg: 'xs', xl: 'sm' } : 'sm'}
              fontWeight="semibold"
              whiteSpace="nowrap"
              color={value === undefined ? 'fg.subtle' : rating === 'good' ? 'green.11' : rating === 'needs-improvement' ? 'amber.11' : rating === 'poor' ? 'red.11' : 'fg.default'}
              data-testid={`metric-${tile.key}`}
            >
              {format(tile.key, value)}
            </Text>
          </Stack>
        )
      })}
    </Grid>
  )
}
