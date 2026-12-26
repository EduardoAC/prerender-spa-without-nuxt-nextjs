import { forwardRef, type ReactNode } from 'react'
import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { AbsoluteCenter, Badge, Card, Heading, Spinner, Text } from '@/components/ui'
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
 * The checkout in its iframe, whole. The iframe always has the same viewport, the
 * `checkout` size tokens (a phone-wide page, tall enough for the longest checkout),
 * so every variant lays out the same way in every slot. It's then scaled down, never
 * reflowed, to the largest size that fits the slot. The slot's height is a token too,
 * so the card's height is known before anything loads, and nothing moves while it does.
 *
 * The scale divides lengths (CSS typed arithmetic, Chromium 140 and later). Where a
 * browser can't, it drops the declaration and the checkout shows at full size, clipped.
 */
const Checkout = forwardRef<HTMLIFrameElement, { title: string; height: 'raceFrame' | 'presentFrame'; idle: boolean }>(function Checkout({ title, height, idle }, ref) {
  return (
    <Box position="relative" w="full" h={height} overflow="hidden" containerType="size" borderRadius="l2" bg="canvas">
      <Box
        as="iframe"
        ref={ref}
        title={title}
        position="absolute"
        top="0"
        left="50%"
        translate="-50% 0"
        w="checkout.width"
        h="checkout.height"
        transformOrigin="top center"
        scale="min(calc(100cqw / token(sizes.checkout.width)), calc(100cqh / token(sizes.checkout.height)))"
        bg="canvas"
      />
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

/**
 * One checkout with its live "visible" and "usable" timings. By default it's a frame
 * in the Side by side race, kept compact so both rows fit in the window. `present` is
 * the Presentation tab: large type, only LCP vs Ready, one card tall enough to fill it.
 */
export const VariantFrame = forwardRef<HTMLIFrameElement, { variant: Variant; state: FrameState; present?: boolean }>(function VariantFrame({ variant, state, present }, ref) {
  const usable = state.status === 'measured' ? state.ready : state.readyAt
  const visible = state.status === 'measured' ? state.lcp : undefined
  const title = `${variant.label} checkout`
  const idle = state.status === 'idle'
  if (present) {
    return (
      <Card.Root data-testid={`frame-${variant.id}`} data-status={state.status}>
        <Card.Header gap="4">
          <HStack gap="3" justify="space-between" minH="10">
            <Heading as="h2" textStyle="3xl" truncate>
              {variant.label}
            </Heading>
            {state.status === 'loading' && <Spinner size="lg" />}
            {state.status === 'timeout' && (
              <Badge colorPalette="red" variant="solid" size="xl">
                No Ready
              </Badge>
            )}
          </HStack>
          <Grid columns={2} gap="6">
            <Stat label="Visible (LCP)">
              <Heading as="p" textStyle={{ base: '3xl', lg: '4xl' }} whiteSpace="nowrap" color={visible === undefined ? 'fg.subtle' : 'fg.default'} data-testid="present-visible">
                {ms(visible)}
              </Heading>
            </Stat>
            <Stat label="Usable (Ready)">
              <Heading as="p" textStyle={{ base: '3xl', lg: '4xl' }} whiteSpace="nowrap" color={usable === undefined ? 'fg.subtle' : 'fg.default'} data-testid="present-usable">
                {ms(usable)}
              </Heading>
            </Stat>
          </Grid>
        </Card.Header>
        <Card.Body>
          <Checkout ref={ref} title={title} height="presentFrame" idle={idle} />
        </Card.Body>
      </Card.Root>
    )
  }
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
        <Checkout ref={ref} title={title} height="raceFrame" idle={idle} />
      </Card.Body>
    </Card.Root>
  )
})
