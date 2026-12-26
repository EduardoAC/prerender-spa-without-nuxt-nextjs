import { useCallback, useEffect, useState } from 'react'
import { Box, HStack, Stack, styled } from 'styled-system/jsx'
import { Alert, Badge, Button, Card, Text } from '@/components/ui'
import type { EdgeSession } from '@/lib/edge'
import { CPU_RATES, filmstrip, LAB_ORIGIN, type LabHealth, type LabRun, labHealth, labRun, slotState } from '@/lib/lab'
import { variantById } from '@/lib/variants'
import { Choice } from './Choice'
import type { StartupScenario } from '@/contract/startup'
import { scenarioFor } from '@/lib/runner'

export interface LabPanelProps {
  variants: string[]
  page: { market: string; locale: string; journey: string }
  /** The opt-in start-up scenario, as in the controls above. */
  startup: StartupScenario
  /** The latency, bandwidth and cache the controls above describe; null while they're invalid. */
  session: EdgeSession | null
  /** The in-browser run and the lab share the edge session, so they don't run at once. */
  blocked: boolean
  onRunning(running: boolean): void
  /** The CPU slowdown, kept by the page so the Slow phone preset can set it. */
  cpu: (typeof CPU_RATES)[number]
  onCpu(cpu: (typeof CPU_RATES)[number]): void
}

const STEPS = ['100', '250', '500'] as const
/** A screencast frame: an img element with token props. */
const Frame = styled('img')
const ms = (value: number | null | undefined) => (value === null || value === undefined ? '—' : `${Math.round(value)} ms`)

/** Runs the selected variants in the lab's Chromium, with the CPU slowed down, and shows a filmstrip of each. */
export function LabPanel({ variants, page, startup, session, blocked, onRunning, cpu, onCpu }: LabPanelProps) {
  const [health, setHealth] = useState<LabHealth | null | 'checking'>('checking')
  const [step, setStep] = useState<(typeof STEPS)[number]>('250')
  const [runs, setRuns] = useState<LabRun[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const check = useCallback(() => {
    setHealth('checking')
    labHealth().then(setHealth)
  }, [])
  useEffect(check, [check])

  const run = async () => {
    if (!session) return
    setProblem(null)
    setRuns([])
    onRunning(true)
    try {
      for (const variant of variants) {
        setCurrent(variant)
        const result = await labRun({ variant, page, startup: scenarioFor(variant, startup), cpu: Number(cpu), session })
        setRuns((done) => [...done, result])
      }
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setCurrent(null)
      onRunning(false)
    }
  }

  // One time axis for every strip, so they line up: until the last Ready.
  const until = Math.max(0, ...runs.map((r) => r.metrics?.ready ?? 0))
  const ready = health !== 'checking' && health?.ok === true

  return (
    <Card.Root data-testid="lab">
      <Card.Header>
        <Card.Title>Lab run: a slow phone's CPU, filmed</Card.Title>
        <Card.Description>
          A web page can't slow down your CPU. The lab can: it loads each checkout in its own Chromium on this machine, slows its CPU through the Chrome DevTools Protocol, and films the load. Latency, bandwidth and cache come from the controls above. It's local only: pnpm start runs it on {LAB_ORIGIN}.
        </Card.Description>
      </Card.Header>
      <Card.Body>
        <Stack gap="4">
          {health === 'checking' ? (
            <Text textStyle="sm" color="fg.muted">
              Looking for the lab…
            </Text>
          ) : !ready ? (
            <Alert.Root status="info" data-testid="lab-missing">
              <Alert.Content>
                <Alert.Title>The lab isn't running</Alert.Title>
                <Alert.Description>
                  {health?.error ?? `Nothing answers at ${LAB_ORIGIN}. It starts with pnpm start at the repo root, or on its own with pnpm -C projects/showcase run lab.`}
                </Alert.Description>
              </Alert.Content>
              <Button size="sm" variant="outline" onClick={check}>
                Check again
              </Button>
            </Alert.Root>
          ) : (
            <Stack gap="3">
              <Choice label="CPU slowdown" value={cpu} onChange={(value) => onCpu(value as typeof cpu)} disabled={current !== null} items={CPU_RATES.map((rate) => ({ value: rate, label: rate === '1' ? 'None' : `${rate}×` }))} />
              <Choice label="Frame every" value={step} onChange={(value) => setStep(value as typeof step)} items={STEPS.map((s) => ({ value: s, label: `${s} ms` }))} />
              <HStack gap="3" flexWrap="wrap">
                <Button onClick={run} loading={current !== null} disabled={current !== null || blocked || !session || variants.length === 0} data-testid="lab-run">
                  Run {variants.length} variant{variants.length === 1 ? '' : 's'} in the lab
                </Button>
                <Text textStyle="xs" color="fg.muted">
                  {current ? `Loading ${variantById(current).label}…` : `Chromium ${health.chromium}, a 412 × 915 viewport, a fresh cold profile per variant, one load each.`}
                </Text>
              </HStack>
            </Stack>
          )}
          {problem && (
            <Alert.Root status="error">
              <Alert.Content>
                <Alert.Description>{problem}</Alert.Description>
              </Alert.Content>
            </Alert.Root>
          )}
          {runs.map((result) => (
            <Strip key={result.variant} result={result} step={Number(step)} until={until} />
          ))}
        </Stack>
      </Card.Body>
    </Card.Root>
  )
}

function Strip({ result, step, until }: { result: LabRun; step: number; until: number }) {
  const slots = filmstrip(result.frames, step, until)
  const m = result.metrics
  return (
    <Stack gap="2" data-testid={`strip-${result.variant}`}>
      <HStack gap="2" flexWrap="wrap">
        <Text fontWeight="semibold">{variantById(result.variant).label}</Text>
        <Badge variant="outline">TTFB {ms(m?.ttfb)}</Badge>
        <Badge variant="outline">FCP {ms(m?.fcp)}</Badge>
        <Badge colorPalette="green" variant="subtle">
          LCP {ms(m?.lcp)}
        </Badge>
        <Badge colorPalette="green" variant="solid">
          Ready {ms(m?.ready)}
        </Badge>
        <Badge variant="outline" title="Total Blocking Time from FCP to Ready, with the CPU slowed down">
          TBT {ms(m?.tbt)}
        </Badge>
        <Badge variant="subtle">CPU {result.cpu}×</Badge>
      </HStack>
      <HStack gap="2" overflowX="auto" alignItems="flex-start" pb="2">
        {slots.map((slot) => {
          const state = slotState(slot.t, m)
          return (
            <Stack key={slot.t} gap="1" flexShrink="0" alignItems="center" data-state={state}>
              {slot.frame ? (
                <Frame src={slot.frame.src} alt={`${variantById(result.variant).label} at ${slot.t} ms`} w="16" borderRadius="l1" boxShadow="sm" />
              ) : (
                <Box w="16" h="36" borderRadius="l1" boxShadow="sm" bg="gray.surface.bg" />
              )}
              <Text textStyle="xs" color={state === 'usable' ? 'fg.default' : 'fg.muted'} fontWeight={state === 'loading' ? 'normal' : 'semibold'}>
                {(slot.t / 1000).toFixed(slot.t % 1000 === 0 ? 0 : 2)} s
              </Text>
              {state !== 'loading' && (
                <Badge size="sm" colorPalette="green" variant={state === 'usable' ? 'solid' : 'subtle'}>
                  {state === 'usable' ? 'Ready' : 'LCP'}
                </Badge>
              )}
            </Stack>
          )
        })}
      </HStack>
    </Stack>
  )
}
