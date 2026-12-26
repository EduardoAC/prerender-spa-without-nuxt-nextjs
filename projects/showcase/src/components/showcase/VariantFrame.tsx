import { forwardRef } from 'react'
import { Box, HStack } from 'styled-system/jsx'
import { AbsoluteCenter, Badge, Card, Spinner, Text } from '@/components/ui'
import type { Variant } from '@/lib/variants'
import { MetricTiles } from './MetricTiles'
import { Timeline } from './Timeline'

export interface FrameState {
  status: 'idle' | 'loading' | 'ready' | 'measured' | 'timeout'
  /** ms since the host started the frame, live, from `prerender-pay:ready`. */
  readyAt?: number
  /** From the metrics message, ms since the frame's navigation start. */
  ttfb?: number | null
  fcp?: number | null
  lcp?: number | null
  ready?: number
  tbt?: number | null
  cls?: number | null
  /** From the vitals messages after the metrics: null until the customer interacts. */
  inp?: number | null
  /** Stage marks from the metrics, for the timeline. */
  stages?: Record<string, number>
}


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

/** One checkout in the Side by side race: its rated Web Vitals, its timeline from 0 ms to Ready, and the checkout itself. */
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
        <MetricTiles
          values={{
            ttfb: measured ? state.ttfb : undefined,
            fcp: measured ? state.fcp : undefined,
            lcp: measured ? state.lcp : undefined,
            // Ready shows live, from the ready message, before the metrics arrive.
            ready: measured ? state.ready : state.readyAt,
            tbt: measured ? (state.tbt ?? null) : undefined,
            inp: measured ? (state.inp ?? null) : undefined,
            cls: measured ? (state.cls ?? null) : undefined,
            gap: measured && typeof state.lcp === 'number' && typeof state.ready === 'number' ? Math.max(0, state.ready - state.lcp) : measured ? null : undefined,
          }}
        />
        {/* This load on its own scale, 0 ms to its Ready. */}
        <Timeline input={measured ? { ttfb: state.ttfb, lcp: state.lcp, ready: state.ready, stages: state.stages } : { ttfb: null, lcp: null, ready: null }} scale={measured ? (state.ready ?? 0) : 0} testId="timeline" />
      </Card.Header>
      <Card.Body px="4" pb="4">
        <Checkout ref={ref} title={`${variant.label} checkout`} idle={state.status === 'idle'} />
      </Card.Body>
    </Card.Root>
  )
})
