import { forwardRef, type ReactNode } from 'react'
import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { AbsoluteCenter, Badge, Card, Spinner, Text } from '@/components/ui'
import type { Variant } from '@/lib/variants'

export interface FrameState {
  status: 'idle' | 'loading' | 'ready' | 'measured' | 'timeout'
  /** ms since the host started the frame, live, from `prerender-pay:ready`. */
  readyAt?: number
  /** From the metrics message, ms since the frame's navigation start. */
  ttfb?: number | null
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

/** A label over its value. The value's box is always there, "…" until it's known, so the card never changes height. */
function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap="1" minW="0" align="flex-start">
      <Text textStyle="xs" color="fg.muted" truncate>
        {label}
      </Text>
      {children}
    </Stack>
  )
}

/** One checkout in the Side by side race, with its live first byte, "visible" and "usable" timings. */
export const VariantFrame = forwardRef<HTMLIFrameElement, { variant: Variant; state: FrameState }>(function VariantFrame({ variant, state }, ref) {
  const usable = state.status === 'measured' ? state.ready : state.readyAt
  const visible = state.status === 'measured' ? state.lcp : undefined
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
        <Grid columns={3} gap="2">
          <Stat label="First byte">
            <Badge colorPalette="neutral" variant="outline" data-testid="stat-ttfb">
              {ms(state.status === 'measured' ? state.ttfb : undefined)}
            </Badge>
          </Stat>
          <Stat label="Visible">
            <Badge colorPalette={visible === undefined ? 'neutral' : 'green'} variant="subtle" data-testid="stat-visible">
              {ms(visible)}
            </Badge>
          </Stat>
          <Stat label="Usable">
            <Badge colorPalette={usable === undefined ? 'neutral' : 'green'} variant={usable === undefined ? 'subtle' : 'solid'} data-testid="stat-usable">
              {ms(usable)}
            </Badge>
          </Stat>
        </Grid>
      </Card.Header>
      <Card.Body px="4" pb="4">
        <Checkout ref={ref} title={`${variant.label} checkout`} idle={state.status === 'idle'} />
      </Card.Body>
    </Card.Root>
  )
})
