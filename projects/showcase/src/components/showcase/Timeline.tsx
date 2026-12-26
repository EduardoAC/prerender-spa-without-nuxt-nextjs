import { Box, Grid, HStack } from 'styled-system/jsx'
import { Text } from '@/components/ui'
import { buildTimeline, type TimelineInput } from '@/lib/timeline'

const ms = (value: number) => `${Math.round(value)} ms`

const MARKER_LABEL = { ttfb: 'TTFB', lcp: 'LCP', ready: 'Ready' } as const

/**
 * One load from 0 ms to the end of `scale`: the serial start-up steps as
 * segments, ticks for TTFB, LCP and Ready, and the LCP → Ready gap under them.
 * It always takes the same height, with an empty track until the load is in.
 */
export function Timeline({ input, scale, testId }: { input: TimelineInput; scale: number; testId?: string }) {
  const { segments, markers, gap } = buildTimeline(input, scale)
  return (
    // 200 is TIMELINE_COLUMNS, written out: Panda only extracts a literal here.
    <Grid columns={200} columnGap="0" rowGap="1" data-testid={testId} aria-hidden={segments.length === 0}>
      <Box gridRow="1" gridColumn="1 / -1" h="3" borderRadius="l1" bg="gray.3" />
      {segments.map((segment, index) => (
        <Box
          key={segment.key}
          gridRow="1"
          gridColumnStart={segment.start}
          gridColumnEnd={segment.end}
          h="3"
          bg={index % 2 === 0 ? 'gray.6' : 'gray.8'}
          title={`${segment.label}: ${ms(segment.from)} → ${ms(segment.to)}`}
          data-segment={segment.key}
        />
      ))}
      {markers.map((marker) => (
        <Box
          key={marker.key}
          gridRow="1"
          gridColumnStart={marker.line}
          gridColumnEnd={marker.line + 1}
          justifySelf="center"
          w="1"
          h="3"
          borderRadius="l1"
          bg={marker.key === 'ttfb' ? 'gray.12' : marker.key === 'lcp' ? 'indigo.9' : 'green.9'}
          title={`${MARKER_LABEL[marker.key]} ${ms(marker.at)}`}
          data-marker={marker.key}
        />
      ))}
      <Box gridRow="2" gridColumn="1 / -1" h="1" />
      {gap && <Box gridRow="2" gridColumnStart={gap.start} gridColumnEnd={gap.end} h="1" borderRadius="l1" bg="amber.9" title={`LCP → Ready gap: ${ms(gap.ms)}`} />}
      <HStack gridRow="3" gridColumn="1 / -1" gap="2" justify="space-between" minW="0">
        <Text textStyle="xs" color={gap ? 'amber.11' : 'fg.subtle'} fontWeight="medium" truncate data-testid={testId ? `${testId}-gap` : undefined}>
          LCP → Ready gap {gap ? ms(gap.ms) : '…'}
        </Text>
        <Text textStyle="xs" color="fg.subtle" whiteSpace="nowrap">
          {scale > 0 ? ms(scale) : '…'}
        </Text>
      </HStack>
    </Grid>
  )
}

/** What the colours mean, once per panel. */
export function TimelineLegend() {
  const items = [
    { label: 'TTFB', bg: 'gray.12' },
    { label: 'LCP', bg: 'indigo.9' },
    { label: 'Ready', bg: 'green.9' },
    { label: 'LCP → Ready gap', bg: 'amber.9' },
    { label: 'Start-up steps: first byte, config, session, catalog, render', bg: 'gray.6' },
  ] as const
  return (
    <HStack gap="4" flexWrap="wrap">
      {items.map((item) => (
        <HStack key={item.label} gap="1.5">
          <Box w="3" h="3" borderRadius="l1" bg={item.bg === 'gray.12' ? 'gray.12' : item.bg === 'indigo.9' ? 'indigo.9' : item.bg === 'green.9' ? 'green.9' : item.bg === 'amber.9' ? 'amber.9' : 'gray.6'} />
          <Text textStyle="xs" color="fg.muted">
            {item.label}
          </Text>
        </HStack>
      ))}
    </HStack>
  )
}
