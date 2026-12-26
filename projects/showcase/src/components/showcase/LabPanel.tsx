import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, HStack, Stack, styled } from 'styled-system/jsx'
import { Alert, Badge, Button, Card, Text } from '@/components/ui'
import { browserLabRun, browserName } from '@/lib/browser-lab'
import type { EdgeSession } from '@/lib/edge'
import { type Film, filmingUnsupported, startFilming } from '@/lib/film'
import type { Host } from '@/lib/host'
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
  /**
   * Run in this tab instead of the local lab (the GitHub Pages build): the page slows the CPU
   * itself and films the tab, which works for checkouts on this page's origin only.
   */
  inBrowser?: { host: Host; url(variant: string, runId: string): string }
}

const STEPS = ['100', '250', '500'] as const
/** The pause between the tab's recording starting and the first in-browser load. */
const FILM_WARMUP_MS = 1000
/** A screencast frame: an img element with token props. */
const Frame = styled('img')
/** The checkout being filmed in this tab: a phone-sized page, drawn at half size, as the filmstrips are. */
const Phone = styled('iframe')
const Video = styled('video')
/** Why the load wasn't filmed, in the visitor's terms. */
function filmingProblem(failure: unknown): string {
  const name = failure instanceof Error ? failure.name : ''
  if (name === 'NotAllowedError') return 'Sharing this tab was declined, or the browser blocked it.'
  if (name === 'NotSupportedError' || name === 'NotFoundError') return "This browser can't record this tab."
  return failure instanceof Error ? failure.message : String(failure)
}
const ms = (value: number | null | undefined) => (value === null || value === undefined ? '—' : `${Math.round(value)} ms`)

/** Runs the selected variants in the lab's Chromium, with the CPU slowed down, and shows a filmstrip of each. */
export function LabPanel({ variants, page, startup, session, blocked, onRunning, cpu, onCpu, inBrowser }: LabPanelProps) {
  const [health, setHealth] = useState<LabHealth | null | 'checking'>(inBrowser ? { ok: true, chromium: browserName() } : 'checking')
  const [step, setStep] = useState<(typeof STEPS)[number]>('250')
  const [runs, setRuns] = useState<LabRun[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const [unfilmed, setUnfilmed] = useState<string | null>(null)
  const phone = useRef<HTMLIFrameElement>(null)
  const phoneBox = useRef<HTMLDivElement>(null)
  const cropBox = useRef<HTMLDivElement>(null)
  /** An in-browser run is on: its phone frame is shown from before filming starts until the end. */
  const [filming, setFilming] = useState(false)
  const video = useRef<HTMLVideoElement>(null)

  const check = useCallback(() => {
    if (inBrowser) return
    setHealth('checking')
    labHealth().then(setHealth)
  }, [inBrowser])
  useEffect(check, [check])

  // The frames of the last in-browser run are object URLs: let them go with the next run.
  const forget = (done: LabRun[]) => done.forEach((r) => r.frames.forEach((f) => f.src.startsWith('blob:') && URL.revokeObjectURL(f.src)))

  const runInBrowser = async (browser: NonNullable<LabPanelProps['inBrowser']>) => {
    let film: Film | null = null
    // The checkout's frame shows before filming starts: the recording is cropped to it.
    setFilming(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    phoneBox.current?.scrollIntoView({ block: 'nearest' })
    try {
      film = await startFilming(cropBox.current!, video.current!)
      // Let the recording settle before the first load, so starting it doesn't count against that checkout.
      await new Promise((resolve) => setTimeout(resolve, FILM_WARMUP_MS))
    } catch (failure) {
      setUnfilmed(filmingProblem(failure))
    }
    try {
      for (const variant of variants) {
        setCurrent(variant)
        const result = await browserLabRun({ variant, cpu: Number(cpu), host: browser.host, frame: phone.current!, url: (id) => browser.url(variant, id), film })
        setRuns((done) => [...done, result])
      }
    } finally {
      film?.stop()
      setFilming(false)
    }
  }

  const run = async () => {
    if (!session && !inBrowser) return
    setProblem(null)
    setUnfilmed(null)
    setRuns((done) => (forget(done), []))
    onRunning(true)
    try {
      if (inBrowser) await runInBrowser(inBrowser)
      else
        for (const variant of variants) {
          setCurrent(variant)
          const result = await labRun({ variant, page, startup: scenarioFor(variant, startup), cpu: Number(cpu), session: session! })
          setRuns((done) => [...done, result])
        }
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setCurrent(null)
      onRunning(false)
    }
  }

  // One time axis for every strip, so they line up: until the last Ready, or the last LCP when a
  // checkout paints its content after Ready, so the strip ends on what the visitor saw.
  const until = Math.max(0, ...runs.map((r) => Math.max(r.metrics?.ready ?? 0, r.metrics?.lcp ?? 0)))
  const ready = health !== 'checking' && health?.ok === true

  return (
    <Card.Root data-testid="lab">
      <Card.Header>
        <Card.Title>Film the load</Card.Title>
        <Card.Description>
          {inBrowser
            ? "One load per checkout, in this tab, over your own network, with the CPU slowed down by the page itself. To film it, the browser asks to share this tab: the recording is cropped to the checkout and stays on your machine. Without it, each frame is drawn from the checkout's page instead."
            : `One load per checkout, with the CPU slowed down and the latency and bandwidth from the settings above. It's local only: pnpm start runs the lab on ${LAB_ORIGIN}.`}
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
                <Button onClick={run} loading={current !== null} disabled={current !== null || blocked || (!session && !inBrowser) || variants.length === 0} data-testid="lab-run">
                  Run {variants.length} variant{variants.length === 1 ? '' : 's'} in the lab
                </Button>
                <Text textStyle="xs" color="fg.muted">
                  {current
                    ? `Loading ${variantById(current).label}…`
                    : inBrowser
                      ? `${health.chromium}, a 412 × 915 viewport, one load each. The slowdown is approximate: close to Chrome's own for the SPAs, gentler for the SSG wrappers.${filmingUnsupported() ? ` ${filmingUnsupported()} The frames are drawn from the page instead.` : ''}`
                      : `Chromium ${health.chromium}, a 412 × 915 viewport, a fresh cold profile per variant, one load each.`}
                </Text>
              </HStack>
            </Stack>
          )}
          {inBrowser && (
            // The phone the checkouts load in, shown while the lab runs: a browser only paints, and so
            // only films and measures, a frame that's on screen. The video plays the tab's recording.
            <HStack ref={phoneBox} hidden={!filming} gap="4" alignItems="flex-start" data-testid="lab-phone">
              <Box ref={cropBox} w="labPhone.shownWidth" h="labPhone.shownHeight" overflow="hidden" borderRadius="l2" boxShadow="sm" bg="canvas" flexShrink="0">
                <Phone ref={phone} title="The checkout being filmed" w="labPhone.width" h="labPhone.height" transform="scale(0.5)" transformOrigin="top left" border="none" bg="canvas" />
              </Box>
              <Text textStyle="sm" color="fg.muted" maxW="xs">
                {current && `Loading ${variantById(current).label} with a ${cpu}× slower CPU. Keep this tab in front until the lab is done.`}
              </Text>
              <Video ref={video} w="1" h="1" opacity="0" pointerEvents="none" position="absolute" aria-hidden="true" />
            </HStack>
          )}
          {unfilmed && (
            <Alert.Root status="info" data-testid="lab-unfilmed">
              <Alert.Content>
                <Alert.Title>Drawn from the page, not recorded</Alert.Title>
                <Alert.Description>
                  {unfilmed} So each frame is drawn from the checkout's page as it loaded: the same content and layout, without the screen's own pixels. The timings and the LCP and Ready marks are from each load either way.
                </Alert.Description>
              </Alert.Content>
            </Alert.Root>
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
  // A run with no frames at all wasn't filmed: grey, not the white of a page that hasn't painted yet.
  const filmed = result.frames.length > 0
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
        {result.filmedBy === 'page' && (
          <Badge variant="outline" title="Drawn from the checkout's page as it loaded, not recorded from the screen">
            Drawn from the page
          </Badge>
        )}
      </HStack>
      {/* The frames share the row's width, never wrapping: past their smallest size, the row scrolls. */}
      <HStack gap="2" overflowX="auto" alignItems="flex-start" pb="2">
        {slots.map((slot) => {
          const state = slotState(slot.t, m)
          return (
            <Stack key={slot.t} gap="1" flex="1" minW="12" maxW="52" alignItems="center" data-state={state}>
              {slot.frame ? (
                <Frame src={slot.frame.src} alt={`${variantById(result.variant).label} at ${slot.t} ms`} w="full" aspectRatio="phone" borderRadius="l1" boxShadow="sm" />
              ) : (
                <Box w="full" aspectRatio="phone" borderRadius="l1" boxShadow="sm" bg={filmed ? 'gray.surface.bg' : 'gray.subtle.bg'} />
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
