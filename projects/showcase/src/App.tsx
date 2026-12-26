import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box, Container, Grid, HStack, Stack } from 'styled-system/jsx'
import { AboutPanel } from '@/components/showcase/AboutPanel'
import { Choice } from '@/components/showcase/Choice'
import { CostsPanel } from '@/components/showcase/CostsPanel'
import { Footer } from '@/components/showcase/Footer'
import { HomePage } from '@/components/showcase/HomePage'
import { PageIntro } from '@/components/showcase/PageIntro'
import { ResultsTables } from '@/components/showcase/ResultsTables'
import { SiteNav } from '@/components/showcase/SiteNav'
import { documentTitle, hrefFor, type Page, pagesFor, parseRoute } from '@/lib/route'
import { type FrameState, VariantFrame } from '@/components/showcase/VariantFrame'
import { Alert, Button, Card, Text } from '@/components/ui'
import type { Journey } from '@/contract/page-model'
import type { MetricsMessage } from '@/contract/metrics'
import type { StartupScenario } from '@/contract/startup'
import { strategyCosts } from '@/lib/costs'
import { LabPanel } from '@/components/showcase/LabPanel'
import { TimelinesPanel } from '@/components/showcase/TimelinesPanel'
import { CPU_RATES } from '@/lib/lab'
import { NetworkControls } from '@/components/showcase/NetworkControls'
import { type BuildReport, edgeOrigin, getBuildReport, getProfiles, type Profile, setEdgeSession } from '@/lib/edge'
import { edgeSession, FLAGS_WAITS, latencyFor, networkLabel, parseLatency } from '@/lib/network'
import { createHost } from '@/lib/host'
import { link } from '@/lib/links'
import { runPlan, scenarioFor, withTimeout } from '@/lib/runner'
import { parseResultKey, resultKey, type RunOrder, type RunResult, summarise, toCsv } from '@/lib/stats'
import { siteRoot, STATIC_SITE, variantsFor } from '@/lib/site'
import { checkoutUrl, type Framework, localesFor, MARKETS, staticCheckoutUrl, type Strategy, variantById } from '@/lib/variants'

const edge = edgeOrigin(window.location, import.meta.env.DEV)
// On GitHub Pages the site lives under the repository's path, and there's no edge.
const site = STATIC_SITE ? siteRoot(window.location) : edge
const VARIANTS = variantsFor(STATIC_SITE)
const PAGES = pagesFor(STATIC_SITE)
/** index.html's title, the searchable one, kept for the home page. */
const HOME_TITLE = document.title
/** What the results call the network when nothing adds latency: the reader's own. */
const STATIC_NETWORK = 'GitHub Pages, your own network'
const FALLBACK_PROFILES: Record<string, Profile> = { none: { edge: 0, origin: 0, server: 0, label: 'No added latency' } }
const TIMEOUT_MS = 20_000
/** The Slow phone preset: the edge's high-latency profile, slow 4G, and a 4× slower CPU in the lab. */
const SLOW_PHONE = { profile: 'high-latency', bandwidth: '1600', labCpu: '4' } as const

const byStrategy = (ids: string[]): Record<Strategy, string[]> => ({
  spa: ids.filter((id) => variantById(id).strategy === 'spa'),
  ssg: ids.filter((id) => variantById(id).strategy === 'ssg'),
  ssr: ids.filter((id) => variantById(id).strategy === 'ssr'),
})

function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function App() {
  const [page, setPage] = useState<Page>(() => parseRoute(window.location.hash, STATIC_SITE))
  useEffect(() => {
    const onHash = () => setPage(parseRoute(window.location.hash, STATIC_SITE))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    document.title = documentTitle(page, HOME_TITLE)
    window.scrollTo({ top: 0 })
  }, [page])
  const [framework, setFramework] = useState<Framework | 'both'>('both')
  const [selected, setSelected] = useState<string[]>(VARIANTS.map((v) => v.id))
  const [market, setMarket] = useState('pl')
  const [locale, setLocale] = useState(localesFor('pl')[0]!)
  const [journey, setJourney] = useState<Journey>('deposit')
  const [profiles, setProfiles] = useState<Record<string, Profile>>(FALLBACK_PROFILES)
  const [profile, setProfile] = useState('none')
  const [custom, setCustom] = useState({ edge: '20', origin: '100', server: '5' })
  const [bandwidth, setBandwidth] = useState('none')
  // The lab's CPU slowdown lives here, so the Slow phone preset can set it with the network.
  const [labCpu, setLabCpu] = useState<(typeof CPU_RATES)[number]>('4')
  /** What the controls were before Slow phone was switched on, to put back when it's switched off. */
  const beforeSlowPhone = useRef<{ profile: string; bandwidth: string; labCpu: (typeof CPU_RATES)[number] } | null>(null)
  const latency = latencyFor(profile, profiles, parseLatency(custom))
  const [cache, setCache] = useState<'warm' | 'cold'>('warm')
  const [runs, setRuns] = useState('1')
  const [hostDelay, setHostDelay] = useState('0')
  const [startup, setStartup] = useState<StartupScenario>('default')
  const [flags, setFlags] = useState('usual')
  // The host's per-market flag (PLAN.md decision 2): prerendered SSG page or SPA fallback.
  const [entryByMarket, setEntryByMarket] = useState<Record<string, 'ssg' | 'spa'>>({})
  const entry = entryByMarket[market] ?? 'ssg'
  const [frames, setFrames] = useState<Record<string, FrameState>>({})
  const [results, setResults] = useState<RunResult[]>([])
  /** Vitals that arrive before their run's result is stored are kept here and applied when it is. */
  const vitalsByRun = useRef(new Map<string, NonNullable<RunResult['vitals']>>())
  const [reports, setReports] = useState<Record<string, BuildReport | null>>({})
  const [running, setRunning] = useState(false)
  // The lab and an in-browser run share the edge session, so only one runs at a time.
  const [labRunning, setLabRunning] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [hiddenDuringRun, setHiddenDuringRun] = useState(false)

  const frameRefs = useRef(new Map<string, HTMLIFrameElement>())
  const host = useMemo(() => createHost(window, { delayMs: 0, channel: 'web', theme: 'light' }), [])
  useEffect(() => () => host.dispose(), [host])
  useEffect(() => host.setOptions({ delayMs: Number(hostDelay) }), [host, hostDelay])

  useEffect(() => {
    if (!STATIC_SITE) getProfiles(edge).then(setProfiles, () => setProblem(`The edge server isn't answering at ${edge.origin}. Start the whole demo with pnpm start at the repo root.`))
    Promise.all(VARIANTS.map(async (v) => [v.id, await getBuildReport(site, v.id)] as const)).then((entries) => setReports(Object.fromEntries(entries)))
  }, [])

  const visible = VARIANTS.filter((v) => framework === 'both' || v.framework === framework)
  const active = selected.filter((id) => visible.some((v) => v.id === id))
  // Side by side is a race: every selected variant starts at the same moment. One variant alone runs by itself.
  const order: RunOrder = active.length > 1 ? 'concurrent' : 'sequential'
  const rowRef = useRef<HTMLDivElement>(null)
  const setFrame = useCallback((id: string, next: FrameState) => setFrames((current) => ({ ...current, [id]: next })), [])

  const load = useCallback(
    (variant: string, runId: string) => {
      const frame = frameRefs.current.get(variant)
      if (!frame) return Promise.resolve(null)
      setFrame(variant, { status: 'loading' })
      const metrics = new Promise<MetricsMessage>((resolve) => {
        host.start(variant, () => frame.contentWindow, runId, {
          onReady: (at) => setFrames((current) => ({ ...current, [variant]: { ...current[variant], status: 'ready', readyAt: at } })),
          onMetrics: (message) => {
            const m = message.metrics
            setFrames((current) => ({
              ...current,
              // INP may already have arrived; the vitals messages only ever follow the metrics, but keep it if so.
              [variant]: { status: 'measured', ttfb: m.ttfb, fcp: m.fcp, lcp: m.lcp, ready: m.ready, tbt: m.tbt ?? null, cls: m.cls ?? null, inp: current[variant]?.inp ?? null, stages: m.stages },
            }))
            resolve(message)
          },
          // After the metrics: INP once the visitor interacts, and CLS as it grows. They update the card and the run's result.
          onVitals: (message) => {
            setFrames((current) => ({ ...current, [variant]: { ...current[variant]!, inp: message.inp, cls: message.cls ?? current[variant]?.cls ?? null } }))
            vitalsByRun.current.set(runId, { inp: message.inp, cls: message.cls })
            setResults((current) => current.map((result) => (result.runId === runId ? { ...result, vitals: { inp: message.inp, cls: message.cls } } : result)))
          },
        })
      })
      // Chrome doesn't render off-screen cross-origin frames (and a hidden tab
      // doesn't paint at all), so the frame being measured is brought into view.
      // In a race the whole row is brought into view once, before it starts.
      if (order === 'sequential') (frame.closest('[data-testid^="frame-"]') ?? frame).scrollIntoView({ block: 'start' })
      const page = { market, locale, journey }
      frame.src = STATIC_SITE ? staticCheckoutUrl(site, variant, page, runId, entry) : checkoutUrl(edge, variant, page, runId, entry, scenarioFor(variant, startup))
      return withTimeout(metrics, TIMEOUT_MS).then((message) => {
        if (!message) setFrames((current) => ({ ...current, [variant]: { ...current[variant], status: 'timeout' } }))
        return message
      })
    },
    [host, market, locale, journey, entry, startup, order, setFrame],
  )

  const run = useCallback(async () => {
    setRunning(true)
    setProblem(null)
    setHiddenDuringRun(document.hidden)
    const onVisibility = () => document.hidden && setHiddenDuringRun(true)
    document.addEventListener('visibilitychange', onVisibility)
    try {
      // A slow flags service only matters to the chains that call it.
      const flagsWait = startup === 'default' ? 'usual' : flags
      if (!STATIC_SITE) await setEdgeSession(edge, edgeSession(profile, cache, latency, bandwidth, flagsWait))
      const network = STATIC_SITE ? STATIC_NETWORK : networkLabel(profile, latency, bandwidth, flagsWait)
      if (order === 'concurrent') rowRef.current?.scrollIntoView({ block: 'start' })
      await runPlan({ variants: active, runs: Number(runs), profile: network, cache, hostDelayMs: Number(hostDelay), entry, startup, order }, load, (result) => {
        const vitals = vitalsByRun.current.get(result.runId)
        setResults((current) => [...current, vitals ? { ...result, vitals } : result])
      })
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      document.removeEventListener('visibilitychange', onVisibility)
      setRunning(false)
    }
  }, [active, runs, profile, cache, hostDelay, startup, flags, load, latency, bandwidth, order])

  // Rows in the variants' order, whichever finished first: a race reports in finishing order.
  const summaries = useMemo(() => {
    const position = (key: string) => VARIANTS.findIndex((v) => v.id === parseResultKey(key).variant)
    // sort is stable, so rows of the same variant keep the order they first appeared in.
    return [...new Set(results.map(resultKey))].sort((a, b) => position(a) - position(b)).map((key) => summarise(key, results))
  }, [results])
  const summaryById = useMemo(() => Object.fromEntries(summaries.map((s) => [s.variant, s])), [summaries])
  // The cost panel reads one summary per variant: runs loaded alone when there are any, else the race's.
  const costSummaries = useMemo(
    () =>
      Object.fromEntries(
        VARIANTS.flatMap((v) => {
          const summary = summaryById[v.id] ?? summaryById[`${v.id}@concurrent`]
          return summary ? [[v.id, summary] as const] : []
        }),
      ),
    [summaryById],
  )
  const costs = useMemo(() => strategyCosts(costSummaries, reports, byStrategy(VARIANTS.map((v) => v.id))), [costSummaries, reports])

  const onExport = (kind: 'json' | 'csv') => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    if (kind === 'csv') download(`prerender-pay-checkout-runs-${stamp}.csv`, 'text/csv', toCsv(results))
    else download(`prerender-pay-checkout-runs-${stamp}.json`, 'application/json', `${JSON.stringify({ exportedAt: new Date().toISOString(), summaries, buildReports: reports, runs: results }, null, 2)}\n`)
  }

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((v) => v !== id) : [...current, id]))
  const chooseFramework = (value: string) => {
    const next = value as Framework | 'both'
    setFramework(next)
    setSelected(VARIANTS.filter((v) => next === 'both' || v.framework === next).map((v) => v.id))
  }
  const chooseMarket = (value: string) => {
    setMarket(value)
    setLocale(localesFor(value)[0]!)
  }
  const slowPhone = profile === SLOW_PHONE.profile && bandwidth === SLOW_PHONE.bandwidth && labCpu === SLOW_PHONE.labCpu
  const toggleSlowPhone = () => {
    if (slowPhone) {
      const before = beforeSlowPhone.current ?? { profile: 'none', bandwidth: 'none', labCpu: '1' as const }
      setProfile(before.profile)
      setBandwidth(before.bandwidth)
      setLabCpu(before.labCpu)
      beforeSlowPhone.current = null
      return
    }
    beforeSlowPhone.current = { profile, bandwidth, labCpu }
    setProfile(SLOW_PHONE.profile)
    setBandwidth(SLOW_PHONE.bandwidth)
    setLabCpu(SLOW_PHONE.labCpu)
  }
  const frameRef = (id: string) => (element: HTMLIFrameElement | null) => {
    if (element) frameRefs.current.set(id, element)
    else frameRefs.current.delete(id)
  }
  const repo = link('project.repo')
  const busy = running || labRunning

  /** The run settings, on the race and the lab: one set of state, so both pages run the same page and network. */
  const controls = (mode: 'race' | 'lab') => (
    <Card.Root data-testid={`controls-${mode}`}>
      <Card.Header>
        <Card.Title>{mode === 'race' ? 'Controls' : 'What the lab loads'}</Card.Title>
        <Card.Description>
          {mode === 'lab'
            ? 'The same settings as the race: change them on either page. The lab loads each checkout you pick on its own, one after the other, always with a cold cache.'
            : STATIC_SITE
              ? 'The run is a race: every selected variant starts at the same moment, sharing your CPU and network, and its results are marked concurrent. Select one variant to load it alone. Every request goes to the GitHub Pages CDN over your network, as it is.'
              : 'The run is a race: every selected variant starts at the same moment, sharing your CPU and the downlink, and its results are marked concurrent. Select one variant to load it alone, with nothing competing. The latency, bandwidth and cache mode are applied by the edge server, to every request a checkout makes.'}
        </Card.Description>
      </Card.Header>
      <Card.Body>
        <Stack gap="3">
          <Choice label="Framework" value={framework} onChange={chooseFramework} items={[{ value: 'both', label: 'Both' }, { value: 'vue', label: 'Vue' }, { value: 'react', label: 'React' }]} />
          <HStack gap="3" flexWrap="wrap">
            <Text textStyle="sm" fontWeight="medium" minW="24">
              Variants
            </Text>
            {visible.map((v) => (
              <Button key={v.id} size="sm" variant={selected.includes(v.id) ? 'solid' : 'outline'} aria-pressed={selected.includes(v.id)} onClick={() => toggle(v.id)} data-testid={`toggle-${v.id}`}>
                {v.label}
              </Button>
            ))}
          </HStack>
          <Choice label="Market" value={market} onChange={chooseMarket} items={Object.keys(MARKETS.markets).map((m) => ({ value: m, label: m.toUpperCase() }))} />
          <Choice label="Locale" value={locale} onChange={setLocale} items={localesFor(market).map((l) => ({ value: l, label: l }))} />
          {mode === 'race' && (
            <Choice
              label="SSG entry"
              value={entry}
              onChange={(value) => setEntryByMarket((current) => ({ ...current, [market]: value as 'ssg' | 'spa' }))}
              items={[{ value: 'ssg', label: `Prerendered in ${market.toUpperCase()}` }, { value: 'spa', label: 'SPA fallback' }]}
            />
          )}
          <Choice label="Journey" value={journey} onChange={(value) => setJourney(value as Journey)} items={MARKETS.journeys.map((j) => ({ value: j, label: j }))} />
          {!STATIC_SITE && (
            <>
              <HStack gap="3" flexWrap="wrap">
                <Text textStyle="sm" fontWeight="medium" minW="24">
                  Preset
                </Text>
                <Button
                  size="sm"
                  variant={slowPhone ? 'solid' : 'outline'}
                  aria-pressed={slowPhone}
                  onClick={toggleSlowPhone}
                  disabled={busy || !(SLOW_PHONE.profile in profiles)}
                  data-testid="slow-phone"
                >
                  Simulate a slow phone
                </Button>
                <Text textStyle="xs" color="fg.muted" maxW="xl">
                  High latency and slow 4G on every request, and a 4× slower CPU in the lab, so the differences show on a fast machine. A page can't slow your CPU, so in-browser runs use the network part only.
                </Text>
              </HStack>
              <NetworkControls
                profiles={profiles}
                profile={profile}
                onProfile={setProfile}
                custom={custom}
                onCustom={setCustom}
                bandwidth={bandwidth}
                onBandwidth={setBandwidth}
                latency={latency}
                disabled={busy}
              />
              {mode === 'race' && (
                <Choice label="Cache" value={cache} onChange={(value) => setCache(value as 'warm' | 'cold')} items={[{ value: 'warm', label: 'Warm' }, { value: 'cold', label: 'Cold (no-store)' }]} />
              )}
              <Choice
                label="Start-up chain"
                value={startup}
                onChange={(value) => setStartup(value as StartupScenario)}
                items={[
                  { value: 'default', label: 'As shipped' },
                  { value: 'serial', label: 'Serial: remote flags, then config' },
                  { value: 'fixed', label: 'Fixed: local flags, config in parallel' },
                ]}
              />
              {startup !== 'default' && <Choice label="Flags service" value={flags} onChange={setFlags} items={FLAGS_WAITS.map(({ value, label }) => ({ value, label }))} />}
            </>
          )}
          {mode === 'race' && (
            <>
              <Choice label="Host reply" value={hostDelay} onChange={setHostDelay} items={['0', '300', '1000', '3000'].map((value) => ({ value, label: `${value} ms` }))} />
              <Choice label="Runs" value={runs} onChange={setRuns} items={['1', '5', '10'].map((value) => ({ value, label: value }))} />
              <HStack gap="2">
                <Button onClick={run} loading={running} disabled={busy || active.length === 0 || latency === null} data-testid="run">
                  Run {active.length} variant{active.length === 1 ? '' : 's'}
                  {order === 'concurrent' ? ' together' : ''} × {runs}
                </Button>
                <Button variant="outline" onClick={() => setResults([])} disabled={running || results.length === 0}>
                  Clear results
                </Button>
              </HStack>
            </>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  )

  const staticNotice = STATIC_SITE && (
    <Alert.Root status="info" data-testid="static-site">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>The static half of the demo, on GitHub Pages</Alert.Title>
        <Alert.Description>
          Pages serves files and runs no code, so this copy has no edge server: no added latency or bandwidth limits, no cold cache, no Nuxt or Next.js variants and no CPU lab.
          Each checkout loads over your own network from the Pages CDN. Pages can't rewrite a request either, so each frame asks for the file the CloudFront Function would have
          picked, with the market in the query. For all six variants and the network controls, clone the repository and run pnpm start.
        </Alert.Description>
        <HStack>
          <Button asChild variant="plain" size="sm">
            <a href={repo.href}>{repo.title}</a>
          </Button>
        </HStack>
      </Alert.Content>
    </Alert.Root>
  )

  return (
    <Container maxW="8xl" py="6" px="4">
      <Stack gap="10">
        <SiteNav pages={PAGES} current={page} busy={busy} />

        {problem && (
          <Alert.Root status="error" data-testid="problem">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Can't run</Alert.Title>
              <Alert.Description>{problem}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}

        {/*
          Every page stays mounted, and only the current one is shown: the race keeps its
          loaded checkouts and the lab its filmstrips while you look at another page.
          The controls are drawn on the race or the lab, whichever is open, over one state.
        */}
        <Box hidden={page !== 'home'}>
          <Stack gap="8">
            <HomePage staticSite={STATIC_SITE} raceRows={summaries.length} />
            {staticNotice}
          </Stack>
        </Box>

        <Box hidden={page !== 'race'} data-page="race">
          <Stack gap="8">
            <PageIntro title="Side by side race">
              {STATIC_SITE
                ? 'The Vue and React SPAs, and the SSG wrapper that prerenders each one without Nuxt or Next.js. Pick a page, press Run, and compare when each one becomes visible and when it becomes usable, on your own network.'
                : 'The Vue and React SPAs, the SSG wrapper that prerenders each one without Nuxt or Next.js, and the same checkout in Nuxt and Next.js. Pick a page and a network, press Run, and compare when each one becomes visible and when it becomes usable.'}
            </PageIntro>
            {staticNotice}
            {hiddenDuringRun && (
              <Alert.Root status="warning" data-testid="hidden-warning">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>This tab was hidden during the run</Alert.Title>
                  <Alert.Description>
                    A hidden tab doesn't paint, so FCP and LCP are missing and streamed SSR content may never be revealed. Keep the tab visible and run again.
                  </Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}
            {page === 'race' && controls('race')}

            {/*
              A row per framework, a column per strategy, so SPA sits over SPA and SSG over SSG.
              Each frame is as tall as its whole checkout. Chrome doesn't paint cross-origin
              frames that are wholly off screen, so the race starts with the rows scrolled into view.
            */}
            <Stack ref={rowRef} gap="4" data-testid="race">
              {(['vue', 'react'] as const).map((framework) => {
                const row = VARIANTS.filter((v) => v.framework === framework && active.includes(v.id))
                if (row.length === 0) return null
                return (
                  <Grid key={framework} columns={{ base: 1, md: STATIC_SITE ? 2 : 3 }} gap="4" data-testid={`race-row-${framework}`}>
                    {row.map((v) => (
                      <Box key={v.id} gridColumn={{ base: 'auto', md: v.strategy === 'spa' ? '1' : v.strategy === 'ssg' ? '2' : '3' }}>
                        <VariantFrame ref={frameRef(v.id)} variant={v} state={frames[v.id] ?? { status: 'idle' }} />
                      </Box>
                    ))}
                  </Grid>
                )
              })}
            </Stack>

            <TimelinesPanel summaries={summaries} />
            <ResultsTables summaries={summaries} reports={reports} onExport={onExport} />
            <HStack gap="3" flexWrap="wrap">
              <Text textStyle="sm" color="fg.muted">
                {summaries.length ? 'Your results now fill in the costs of each option.' : 'Once you have results, the costs page reads them.'}
              </Text>
              <Button asChild variant="outline" size="sm">
                <a href={hrefFor('costs')}>See the costs</a>
              </Button>
            </HStack>
          </Stack>
        </Box>

        {!STATIC_SITE && (
          <Box hidden={page !== 'lab'} data-page="lab">
            <Stack gap="8">
              <PageIntro title="Lab run: a slow phone's CPU, filmed">
                A web page can't slow down your CPU. The lab can: it loads each checkout in its own Chromium on this machine, slows its CPU through the Chrome DevTools Protocol, and
                films the load. Pick the checkouts and the network below, then the CPU slowdown.
              </PageIntro>
              {page === 'lab' && controls('lab')}
              <LabPanel
                variants={active}
                page={{ market, locale, journey }}
                startup={startup}
                session={latency ? edgeSession(profile, 'cold', latency, bandwidth, startup === 'default' ? 'usual' : flags) : null}
                blocked={running}
                onRunning={setLabRunning}
                cpu={labCpu}
                onCpu={setLabCpu}
              />
            </Stack>
          </Box>
        )}

        <Box hidden={page !== 'costs'} data-page="costs">
          <Stack gap="8">
            <PageIntro title="What it costs">
              Every option is valid, and none is free. The first cost is the customer's: the device time and the serial waits before the checkout appears and becomes usable.
              Infrastructure and engineering come next. The numbers come from your race results and from each variant's build report.
            </PageIntro>
            {summaries.length === 0 && (
              <Alert.Root status="info" data-testid="costs-empty">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>No race results yet</Alert.Title>
                  <Alert.Description>The build facts are here already. Run the race and the medians fill in: LCP, Ready, the gap between them and the server time.</Alert.Description>
                  <HStack>
                    <Button asChild size="sm" variant="outline">
                      <a href={hrefFor('race')}>Open the race</a>
                    </Button>
                  </HStack>
                </Alert.Content>
              </Alert.Root>
            )}
            <CostsPanel costs={costs} />
          </Stack>
        </Box>

        <AboutPanel />
        <Footer />
      </Stack>
    </Container>
  )
}
