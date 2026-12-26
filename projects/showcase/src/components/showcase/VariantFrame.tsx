import { forwardRef } from 'react'
import { Box, HStack } from 'styled-system/jsx'
import { Badge, Card, Heading, Spinner, Text } from '@/components/ui'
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
 * One checkout in its iframe, with live "visible" and "usable" badges. `tall` is the
 * Single variant tab; otherwise it's a frame in the Side by side race, kept compact so
 * both rows fit in the window.
 */
export const VariantFrame = forwardRef<HTMLIFrameElement, { variant: Variant; state: FrameState; tall?: boolean; present?: boolean }>(function VariantFrame({ variant, state, tall, present }, ref) {
  const usable = state.status === 'measured' ? state.ready : state.readyAt
  if (present) {
    // Presentation mode: large type, only LCP vs Ready.
    return (
      <Card.Root data-testid={`frame-${variant.id}`} data-status={state.status}>
        <Card.Header>
          <Heading as="h2" textStyle="3xl">
            {variant.label}
          </Heading>
          <HStack gap="6" flexWrap="wrap">
            <Heading as="p" textStyle="4xl" data-testid="present-visible">
              LCP {ms(state.status === 'measured' ? state.lcp : undefined)}
            </Heading>
            <Heading as="p" textStyle="4xl" data-testid="present-usable">
              Ready {ms(usable)}
            </Heading>
          </HStack>
        </Card.Header>
        <Card.Body>
          <Box as="iframe" ref={ref} title={`${variant.label} checkout`} w="full" h="4xl" borderRadius="l2" bg="canvas" />
        </Card.Body>
      </Card.Root>
    )
  }
  return (
    <Card.Root h="full" data-testid={`frame-${variant.id}`} data-status={state.status}>
      <Card.Header p={tall ? '6' : '4'} pb={tall ? '6' : '3'}>
        <HStack gap="2" justify="space-between" flexWrap="wrap">
          <Card.Title>{variant.label}</Card.Title>
          <HStack gap="2" flexWrap="wrap">
            {state.status === 'loading' && <Spinner size="sm" />}
            {state.status === 'measured' && (
              <Badge colorPalette="neutral" variant="outline" data-testid="badge-ttfb">
                First byte {ms(state.ttfb)}
              </Badge>
            )}
            <Badge colorPalette={state.status === 'measured' ? 'green' : 'neutral'} variant="subtle" data-testid="badge-visible">
              Visible {ms(state.status === 'measured' ? state.lcp : undefined)}
            </Badge>
            <Badge colorPalette={usable === undefined ? 'neutral' : 'green'} variant={usable === undefined ? 'subtle' : 'solid'} data-testid="badge-usable">
              Usable {ms(usable)}
            </Badge>
            {state.status === 'timeout' && (
              <Badge colorPalette="red" variant="solid">
                No Ready
              </Badge>
            )}
          </HStack>
        </HStack>
        <Card.Description>{variant.how}</Card.Description>
      </Card.Header>
      <Card.Body px={tall ? '6' : '4'} pb={tall ? '6' : '4'}>
        <Box as="iframe" ref={ref} title={`${variant.label} checkout`} w="full" h={tall ? '4xl' : 'raceFrame'} borderRadius="l2" bg="canvas" />
        {state.status === 'idle' && (
          <Text textStyle="sm" color="fg.muted">
            Not loaded yet: press Run.
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  )
})
