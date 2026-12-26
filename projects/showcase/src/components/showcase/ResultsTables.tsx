import { HStack, Stack } from 'styled-system/jsx'
import { Button, Card, Table, Text } from '@/components/ui'
import type { BuildReport } from '@/lib/edge'
import { stageLabel, stagesIn } from '@/lib/stages'
import { GROUPS, type Group, parseResultKey, TIMINGS, type VariantSummary } from '@/lib/stats'
import { variantById } from '@/lib/variants'

/**
 * A row key is a variant id, plus `+spa` for an SSG project's SPA fallback, `~{scenario}` for an
 * opt-in start-up scenario, and `@concurrent` for runs started together with the other variants.
 */
export const rowLabel = (key: string) => {
  const { variant, spaEntry, startup, order } = parseResultKey(key)
  return [variantById(variant).label, spaEntry ? 'SPA entry' : null, startup === 'default' ? null : `${startup} chain`, order === 'concurrent' ? 'concurrent' : null].filter(Boolean).join(' · ')
}

const ms = (value: number | null) => (value === null ? '—' : Math.round(value).toString())
const kb = (bytes: number | undefined) => (bytes === undefined ? '—' : `${Math.round(bytes / 1024)} KB`)
const groups = Object.keys(GROUPS) as Group[]

export function ResultsTables({ summaries, reports, onExport }: { summaries: VariantSummary[]; reports: Record<string, BuildReport | null>; onExport(kind: 'json' | 'csv'): void }) {
  return (
    <Card.Root data-testid="results">
      <Card.Header>
        <HStack gap="2" justify="space-between" flexWrap="wrap">
          <Stack gap="1">
            <Card.Title>Results</Card.Title>
            <Card.Description>
              Median and P90 over the runs, in ms since the checkout's navigation started. Requests and bytes are medians. Rows marked concurrent were started together with the other variants, so they shared the CPU and the
              network: compare them with each other, not with runs loaded alone.
            </Card.Description>
          </Stack>
          <HStack gap="2">
            <Button size="sm" variant="outline" onClick={() => onExport('json')} disabled={!summaries.length}>
              Export JSON
            </Button>
            <Button size="sm" variant="outline" onClick={() => onExport('csv')} disabled={!summaries.length}>
              Export CSV
            </Button>
          </HStack>
        </HStack>
      </Card.Header>
      <Card.Body>
        {summaries.length === 0 ? (
          <Text color="fg.muted">No runs yet.</Text>
        ) : (
          <Stack gap="6" overflowX="auto">
            <Table.Root variant="surface" striped data-testid="timings">
              <Table.Head>
                <Table.Row>
                  <Table.Header>Variant</Table.Header>
                  <Table.Header>Runs</Table.Header>
                  {TIMINGS.map((timing) => (
                    <Table.Header key={timing}>{timing.toUpperCase()} med / P90</Table.Header>
                  ))}
                  <Table.Header>LCP → Ready gap</Table.Header>
                  <Table.Header title="Total Blocking Time, FCP to Ready: a lab metric">TBT med</Table.Header>
                  <Table.Header title="Interaction to Next Paint: runs you interacted with">INP med</Table.Header>
                  <Table.Header title="Cumulative Layout Shift">CLS med</Table.Header>
                  <Table.Header>SSR server time</Table.Header>
                </Table.Row>
              </Table.Head>
              <Table.Body>
                {summaries.map((summary) => (
                  <Table.Row key={summary.variant} data-variant={summary.variant}>
                    <Table.Cell>{rowLabel(summary.variant)}</Table.Cell>
                    <Table.Cell>
                      {summary.runs - summary.failed}/{summary.runs}
                    </Table.Cell>
                    {TIMINGS.map((timing) => (
                      <Table.Cell key={timing} data-timing={timing}>
                        {ms(summary.timings[timing].median)} / {ms(summary.timings[timing].p90)}
                      </Table.Cell>
                    ))}
                    <Table.Cell>{ms(summary.visibleToUsableMs)}</Table.Cell>
                    <Table.Cell data-timing="tbt">{ms(summary.vitals?.tbt ?? null)}</Table.Cell>
                    <Table.Cell data-timing="inp">{ms(summary.vitals?.inp ?? null)}</Table.Cell>
                    <Table.Cell data-timing="cls">{typeof summary.vitals?.cls === 'number' ? summary.vitals.cls.toFixed(2) : '—'}</Table.Cell>
                    <Table.Cell>{ms(summary.serverTimingMs)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
            <StartupChain summaries={summaries} />
            <Table.Root variant="surface" striped data-testid="requests">
              <Table.Head>
                <Table.Row>
                  <Table.Header>Variant</Table.Header>
                  <Table.Header>Requests (total)</Table.Header>
                  {groups.map((group) => (
                    <Table.Header key={group}>{group.toUpperCase()} req / KB</Table.Header>
                  ))}
                  <Table.Header>Transfer (total)</Table.Header>
                  <Table.Header>Pages built</Table.Header>
                  <Table.Header>Build time</Table.Header>
                  <Table.Header>Output size</Table.Header>
                </Table.Row>
              </Table.Head>
              <Table.Body>
                {summaries.map((summary) => {
                  const report = reports[summary.variant]
                  return (
                    <Table.Row key={summary.variant}>
                      <Table.Cell>{rowLabel(summary.variant)}</Table.Cell>
                      <Table.Cell>{summary.requests.total ?? '—'}</Table.Cell>
                      {groups.map((group) => (
                        <Table.Cell key={group}>
                          {summary.requests[group] ?? '—'} / {summary.transferKb[group] ?? '—'}
                        </Table.Cell>
                      ))}
                      <Table.Cell>{summary.transferKb.total ?? '—'} KB</Table.Cell>
                      <Table.Cell>{report ? report.pages : '—'}</Table.Cell>
                      <Table.Cell>{report ? `${Math.round(report.buildMs)} ms` : '—'}</Table.Cell>
                      <Table.Cell>{kb(report?.distBytes)}</Table.Cell>
                    </Table.Row>
                  )
                })}
              </Table.Body>
            </Table.Root>
            <Text textStyle="xs" color="fg.muted">
              Transfer sizes come from the Resource Timing API. A response served from the browser cache counts as 0 KB, which is why warm runs look lighter than cold ones.
            </Text>
          </Stack>
        )}
      </Card.Body>
    </Card.Root>
  )
}

/** When each variant reached each stage of its start-up chain: where it waits. */
function StartupChain({ summaries }: { summaries: VariantSummary[] }) {
  const stages = stagesIn(summaries)
  if (!stages.length) return null
  const rows: Array<{ key: string; label: string; read: (summary: VariantSummary) => number | null }> = [
    { key: 'ttfb', label: 'TTFB', read: (summary) => summary.timings.ttfb.median },
    ...stages.map((stage) => ({ key: stage, label: stageLabel(stage), read: (summary: VariantSummary) => summary.stages[stage] ?? null })),
    { key: 'lcp', label: 'LCP', read: (summary) => summary.timings.lcp.median },
  ]
  return (
    <Stack gap="2">
      <Stack gap="0.5">
        <Text fontWeight="semibold">The start-up chain</Text>
        <Text textStyle="sm" color="fg.muted">
          When each stage was reached, median ms since navigation. Each variant marks the stages it has; the gaps show where it waits.
        </Text>
      </Stack>
      <Table.Root variant="surface" striped data-testid="stages">
        <Table.Head>
          <Table.Row>
            <Table.Header>Stage</Table.Header>
            {summaries.map((summary) => (
              <Table.Header key={summary.variant}>{rowLabel(summary.variant)}</Table.Header>
            ))}
          </Table.Row>
        </Table.Head>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.key} data-stage={row.key}>
              <Table.Cell>{row.label}</Table.Cell>
              {summaries.map((summary) => (
                <Table.Cell key={summary.variant}>{ms(row.read(summary))}</Table.Cell>
              ))}
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Stack>
  )
}
