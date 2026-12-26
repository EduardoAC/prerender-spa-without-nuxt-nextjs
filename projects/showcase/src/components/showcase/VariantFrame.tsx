import { forwardRef } from 'react'
import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { AbsoluteCenter, Badge, Card, Spinner, Text } from '@/components/ui'
import type { Variant } from '@/lib/variants'

export interface FrameState {
  status: 'idle' | 'loading' | 'ready' | 'measured' | 'timeout'
  /** ms since the host started the frame, live, from `prerender-pay:ready`. */
  readyAt?: number
  /** From the metrics message, ms since the frame's navigation start. */
  ttfb?: number | null
  fcp?: number | null
  lcp?: number | null
  ready?: number
}

/** undefined: not known yet. null: measured, but the browser reported no paint (a hidden tab). */
const ms = (value: number | null | undefined) => (value === undefined ? '…' : value === null ? 'n/a' : `${Math.round(value)} ms`)

/**
 * The checkout in its iframe, at full size: the `raceFrame` height is tall enough for
 * the longest checkout at the column width of each breakpoint, so nothing is cut off
 * and nothing is scaled. The height is a token, so the card's height is known before
 * anything loads, and nothing moves while it does.
 */
const Checkout = forwardRef<HTMLIFrameElement, { title: string; idle: boolean }>(function Checkout({ title, idle }, ref) {
  return (
    <Box position="relative" borderRadius="l2" overflow="hidden" bg="canvas">
      <Box as="iframe" ref={ref} title={title} display="block" w="full" h={{ base: 'raceFrame.base', md: 'raceFrame.md', lg: 'raceFrame.lg', xl: 'raceFrame.xl' }} bg="canvas" />
      {idle && (
        <AbsoluteCenter axis="both">
          <Text textStyle="sm" color="fg.muted">
            Not loaded yet: press Run.
          </Text>
        </AbsoluteCenter>
      )}
    </Box>
  )
})

/**
 * The card's timings by their Web Vitals names, in a row: a label over each value.
 * Ready isn't a Web Vital: it's this demo's own mark, when the form is usable. Every
 * value is always there, "…" until it's known, so the card never changes height.
 */
const METRICS = [
  { key: 'ttfb', label: 'TTFB', title: 'Time to First Byte: when the first byte of the page arrived' },
  { key: 'fcp', label: 'FCP', title: 'First Contentful Paint: when anything was first painted' },
  { key: 'lcp', label: 'LCP', title: 'Largest Contentful Paint: when the main content was painted' },
  { key: 'ready', label: 'Ready', title: "Ready, this demo's own mark: the form is usable, with live data and its handlers attached" },
] as const

function Metrics({ values }: { values: Record<(typeof METRICS)[number]['key'], number | null | undefined> }) {
  return (
    <Grid columns={4} gap="2" data-testid="metrics">
      {METRICS.map((metric) => {
        const value = values[metric.key]
        return (
          <Stack key={metric.key} gap="0.5" minW="0" title={metric.title}>
            <Text textStyle="xs" color="fg.muted">
              {metric.label}
            </Text>
            <Text
              textStyle={{ base: 'sm', md: 'xs', lg: 'sm' }}
              whiteSpace="nowrap"
              fontWeight={metric.key === 'ready' ? 'semibold' : 'medium'}
              color={value === undefined ? 'fg.subtle' : metric.key === 'ready' ? 'green.11' : 'fg.default'}
              data-testid={`metric-${metric.key}`}
            >
              {ms(value)}
            </Text>
          </Stack>
        )
      })}
    </Grid>
  )
}

/** One checkout in the Side by side race, with its live TTFB, FCP, LCP and Ready. */
export const VariantFrame = forwardRef<HTMLIFrameElement, { variant: Variant; state: FrameState }>(function VariantFrame({ variant, state }, ref) {
  const measured = state.status === 'measured'
  return (
    <Card.Root h="full" data-testid={`frame-${variant.id}`} data-status={state.status}>
      <Card.Header p="4" pb="3" gap="2">
        <HStack gap="2" justify="space-between" minH="7">
          <Card.Title truncate>{variant.label}</Card.Title>
          {state.status === 'loading' && <Spinner size="sm" />}
          {state.status === 'timeout' && (
            <Badge colorPalette="red" variant="solid">
              No Ready
            </Badge>
          )}
        </HStack>
        <Text textStyle="xs" color="fg.muted" truncate title={variant.how}>
          {variant.how}
        </Text>
        <Metrics
          values={{
            ttfb: measured ? state.ttfb : undefined,
            fcp: measured ? state.fcp : undefined,
            lcp: measured ? state.lcp : undefined,
            // Ready shows live, from the ready message, before the metrics arrive.
            ready: measured ? state.ready : state.readyAt,
          }}
        />
      </Card.Header>
      <Card.Body px="4" pb="4">
        <Checkout ref={ref} title={`${variant.label} checkout`} idle={state.status === 'idle'} />
      </Card.Body>
    </Card.Root>
  )
})
