import { Stack } from 'styled-system/jsx'
import { Card, Text } from '@/components/ui'
import type { VariantSummary } from '@/lib/stats'
import { MetricTiles } from './MetricTiles'
import { rowLabel } from './ResultsTables'
import { Timeline, TimelineLegend } from './Timeline'

/**
 * Every summarised variant's median load, stacked on one time scale, so the
 * LCP → Ready gap can be compared bar against bar: the earlier the client can
 * act, the shorter it gets. Under each bar, its medians as rated number cards.
 */
export function TimelinesPanel({ summaries }: { summaries: VariantSummary[] }) {
  const scale = Math.max(0, ...summaries.map((s) => s.timings.ready.median ?? 0))
  return (
    <Card.Root data-testid="timelines">
      <Card.Header>
        <Card.Title>Timelines on one scale</Card.Title>
        <Card.Description>
          Each variant's median load, from 0 ms to Ready, on the same scale: the start-up steps as segments, and the gap between LCP, when the checkout is on screen, and Ready, when it can be used. The numbers are medians, coloured
          by the Web Vitals thresholds (which Google applies to the 75th percentile of real visits). INP appears once you interact with a checkout; TBT tells most in a lab run, with the CPU slowed down.
        </Card.Description>
      </Card.Header>
      <Card.Body>
        {summaries.length === 0 ? (
          <Text color="fg.muted">No runs yet: press Run, and every variant's timeline appears here.</Text>
        ) : (
          <Stack gap="6">
            <TimelineLegend />
            {summaries.map((summary) => (
              <Stack key={summary.variant} gap="2" data-testid="timeline-row" data-variant={summary.variant}>
                <Text fontWeight="semibold" textStyle="sm">
                  {rowLabel(summary.variant)}
                </Text>
                <Timeline input={{ ttfb: summary.timings.ttfb.median, lcp: summary.timings.lcp.median, ready: summary.timings.ready.median, stages: summary.stages }} scale={scale} />
                <MetricTiles
                  columns="row"
                  values={{
                    ttfb: summary.timings.ttfb.median,
                    fcp: summary.timings.fcp.median,
                    lcp: summary.timings.lcp.median,
                    ready: summary.timings.ready.median,
                    tbt: summary.vitals?.tbt ?? null,
                    inp: summary.vitals?.inp ?? null,
                    cls: summary.vitals?.cls ?? null,
                    gap: summary.visibleToUsableMs,
                  }}
                />
              </Stack>
            ))}
          </Stack>
        )}
      </Card.Body>
    </Card.Root>
  )
}
