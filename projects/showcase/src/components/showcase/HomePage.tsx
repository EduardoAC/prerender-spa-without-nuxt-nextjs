import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { Badge, Button, Card, Heading, Table, Text } from '@/components/ui'
import { LoadSketch } from '@/components/showcase/LoadSketch'
import { link } from '@/lib/links'
import { hrefFor, type Page } from '@/lib/route'
import { type Framework, type Strategy, VARIANTS } from '@/lib/variants'

export interface HomePageProps {
  /** The GitHub Pages build: no edge, so no SSR variants and no lab. */
  staticSite: boolean
  /** Result rows so far, from the race or the costs page's own measurement. */
  resultRows: number
}

interface StrategyInfo {
  strategy: Strategy
  label: string
  what: string
  visible: string
  usable: string
  pays: string
}

// Directional, from docs/PROJECT-BRIEF.md §5: what each one is expected to
// show. The race and the lab measure what it actually does.
const STRATEGIES: StrategyInfo[] = [
  {
    strategy: 'spa',
    label: 'SPA',
    what: 'One build for every market. The browser works out market, locale and payment methods at start-up.',
    visible: 'Only once the start-up chain is done',
    usable: 'At the same moment it appears',
    pays: 'The customer, in waiting time: more round trips hurt far markets most',
  },
  {
    strategy: 'ssg',
    label: 'SSG wrapper',
    what: 'The same SPA, unchanged, prerendered at build time for every market × locale × journey.',
    visible: 'From the first HTML response',
    usable: 'About when the SPA is: the same live calls gate it',
    pays: 'The team: a page per market × locale × journey, and the handoff to the live app',
  },
  {
    strategy: 'ssr',
    label: 'SSR',
    what: 'The checkout rebuilt in Nuxt and Next.js, rendered on a server for every request.',
    visible: 'Early, once the server has rendered it',
    usable: 'After hydration and the host handshake',
    pays: 'Infrastructure on every request, and a rebuild of the journeys',
  },
]

const FRAMEWORKS: Array<{ framework: Framework; label: string }> = [
  { framework: 'vue', label: 'Vue' },
  { framework: 'react', label: 'React' },
]

const TRADE_OFFS: Array<{ key: 'visible' | 'usable' | 'pays'; label: string }> = [
  { key: 'visible', label: 'The customer sees it' },
  { key: 'usable', label: 'The customer can use it' },
  { key: 'pays', label: 'Who pays' },
]

interface Experiment {
  page: Exclude<Page, 'home'>
  title: string
  question: string
  body: string
  action: string
}

// In the order to try them: the race shows the gap, the lab shows it on a slow
// phone, and the costs page puts a price on it.
const EXPERIMENTS: Experiment[] = [
  {
    page: 'race',
    title: 'Race them',
    question: 'Which checkout appears first, and which one can you use first?',
    body: 'Pick a page and a network, press Run, and every checkout you chose starts at the same moment. Each one draws the timeline sketched above, measured.',
    action: 'Open the race',
  },
  {
    page: 'lab',
    title: 'Film them on a slow phone',
    question: 'What does a customer on a low-end phone stare at while it loads?',
    body: "A web page can't slow down your CPU, so the lab loads each checkout in its own Chromium with the CPU slowed, and films the load frame by frame.",
    action: 'Open the lab',
  },
  {
    page: 'costs',
    title: 'Count what it costs',
    question: 'Who pays for each option, and in what?',
    body: "The customer's waiting time first, then infrastructure and engineering, next to each variant's build report.",
    action: 'See the costs',
  },
]

const BUILD_TIME = ['Market and locale', 'Journey: deposit or withdrawal', 'Translations and theme', 'Payment method layout']
const RUNTIME = ['Session and balance', 'Feature flags and experiments', 'Which methods the customer may use', 'The host: web, Android or iOS']

/** The front door: the idea in one picture, the six checkouts, then the way through the experiments. */
export function HomePage({ staticSite, resultRows }: HomePageProps) {
  const writeUp = link('project.page')
  const status: Record<Experiment['page'], string> = {
    race: resultRows ? `${resultRows} result row${resultRows === 1 ? '' : 's'} so far` : 'Not run yet',
    lab: staticSite ? 'Runs in your browser, with an approximate CPU slowdown' : 'Runs on your machine: pnpm start starts the lab',
    costs: resultRows ? 'Filled in from your results' : 'Not measured yet',
  }
  return (
    <Stack gap={{ base: '16', md: '24' }} data-testid="home">
      {/* The problem and the goal, then the picture that says it. */}
      <Stack gap="10">
        <Stack gap="6" maxW="4xl">
          <Heading as="h1" textStyle={{ base: '4xl', md: '6xl' }}>
            Prerender the SPA you already have, without Nuxt or Next.js
          </Heading>
          <Text textStyle={{ base: 'lg', md: 'xl' }} color="fg.muted" maxW="3xl">
            A single-page app shows nothing until its start-up chain has finished. An SSG wrapper puts the page in the first HTML response, built from the same code, with no
            rewrite. This demo runs one fictional checkout, Prerender Pay, six ways, so you can see what that buys and what it costs.
          </Text>
          <HStack gap="3" flexWrap="wrap">
            <Button asChild size="lg">
              <a href={writeUp.href}>Read the full write-up on eduardoac.dev</a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href={hrefFor('race')} data-testid="hero-race">
                Start with the race
              </a>
            </Button>
          </HStack>
        </Stack>

        <Card.Root variant="elevated">
          <Card.Header>
            <Card.Title>One checkout load, three ways</Card.Title>
            <Card.Description>
              A sketch of when the customer can see the checkout, and when they can use it. It follows the shape of a lab run of the Vue checkouts on a slow phone and network;
              the race measures yours.
            </Card.Description>
          </Card.Header>
          <Card.Body>
            <LoadSketch />
          </Card.Body>
        </Card.Root>

        <Stack gap="2" maxW="3xl">
          <Text textStyle={{ base: 'xl', md: '2xl' }} fontWeight="semibold">
            Every option is valid, and none of them is free.
          </Text>
          <Text color="fg.muted">
            The SSG wrapper makes the checkout visible early, but not usable early: the same live calls still decide when the customer can pay. It's worth it when what the customer
            first sees is predictable per market, locale and journey.
          </Text>
        </Stack>
      </Stack>

      {/* The six variants: a column per strategy, a row per framework, then what each column trades. */}
      <Stack gap="6">
        <Stack gap="2" maxW="3xl">
          <Heading as="h2" textStyle={{ base: '2xl', md: '3xl' }}>
            Six checkouts, one difference
          </Heading>
          <Text color="fg.muted">
            The same checkout in Vue and in React, with the same components and theme. Only the rendering strategy changes{staticSite ? '; this copy serves the four static ones' : ''}.
          </Text>
        </Stack>

        {/* On a phone the grid scrolls sideways by itself, not the page. */}
        <Box overflowX="auto">
          <Table.Root variant="surface" data-testid="variant-grid">
            <Table.Caption srOnly>The six checkout variants, and what each rendering strategy trades</Table.Caption>
            <Table.Head>
              <Table.Row>
                <Table.Header>
                  <Text as="span" srOnly>
                    Framework
                  </Text>
                </Table.Header>
                {STRATEGIES.map(({ strategy, label, what }) => (
                  <Table.Header key={strategy} scope="col" verticalAlign="top" minW="3xs">
                    <Stack gap="1" py="2">
                      <Text as="span" textStyle="lg" fontWeight="semibold" color="fg.default">
                        {label}
                      </Text>
                      <Text as="span" textStyle="sm" fontWeight="normal" color="fg.muted" whiteSpace="normal">
                        {what}
                      </Text>
                    </Stack>
                  </Table.Header>
                ))}
              </Table.Row>
            </Table.Head>
            <Table.Body>
              {FRAMEWORKS.map(({ framework, label }) => (
                <Table.Row key={framework}>
                  <Table.Header scope="row" whiteSpace="nowrap">
                    {label}
                  </Table.Header>
                  {STRATEGIES.map(({ strategy }) => {
                    const variant = VARIANTS.find((v) => v.framework === framework && v.strategy === strategy)!
                    const missing = staticSite && strategy === 'ssr'
                    return (
                      <Table.Cell key={strategy} data-variant={variant.id} verticalAlign="top" whiteSpace="normal">
                        <Stack gap="1">
                          <Text fontWeight="semibold" color={missing ? 'fg.muted' : 'fg.default'}>
                            {variant.label}
                          </Text>
                          <Text textStyle="sm" color="fg.muted">
                            {missing ? 'Needs a server: clone the repository and run pnpm start' : variant.how}
                          </Text>
                        </Stack>
                      </Table.Cell>
                    )
                  })}
                </Table.Row>
              ))}
              {TRADE_OFFS.map(({ key, label }) => (
                <Table.Row key={key} data-trade-off={key}>
                  <Table.Header scope="row" verticalAlign="top" color="fg.muted" fontWeight="medium" whiteSpace="nowrap">
                    {label}
                  </Table.Header>
                  {STRATEGIES.map((info) => (
                    <Table.Cell key={info.strategy} verticalAlign="top" whiteSpace="normal">
                      <Text textStyle="sm">{info[key]}</Text>
                    </Table.Cell>
                  ))}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Box>
      </Stack>

      {/* The way through: a real sequence, so the steps are numbered. */}
      <Stack gap="8">
        <Stack gap="2" maxW="3xl">
          <Heading as="h2" textStyle={{ base: '2xl', md: '3xl' }}>
            See it for yourself in three steps
          </Heading>
          <Text color="fg.muted">Each step answers one question with your own measurements. Five minutes is enough to go through all three.</Text>
        </Stack>
        <Grid as="ol" columns={{ base: 1, lg: 3 }} gap={{ base: '10', lg: '8' }} data-testid="experiments">
          {EXPERIMENTS.map((experiment, index) => {
            return (
              <Stack as="li" key={experiment.page} gap="3" data-experiment={experiment.page}>
                <Text textStyle="5xl" fontWeight="light" color="indigo.9" aria-hidden>
                  {index + 1}
                </Text>
                <Heading as="h3" textStyle="xl">
                  {experiment.title}
                </Heading>
                <Text fontWeight="medium">{experiment.question}</Text>
                <Text textStyle="sm" color="fg.muted">
                  {experiment.body}
                </Text>
                <HStack gap="3" flexWrap="wrap" pt="1">
                  <Button asChild variant={index === 0 ? 'solid' : 'outline'}>
                    <a href={hrefFor(experiment.page)}>{experiment.action}</a>
                  </Button>
                  <Badge variant="outline" data-testid={`status-${experiment.page}`}>
                    {status[experiment.page]}
                  </Badge>
                </HStack>
              </Stack>
            )
          })}
        </Grid>
      </Stack>

      {/* The rule that decides what goes in the prerendered page. */}
      <Stack gap="6">
        <Stack gap="2" maxW="3xl">
          <Heading as="h2" textStyle={{ base: '2xl', md: '3xl' }}>
            What goes in the prerendered page
          </Heading>
          <Text color="fg.muted">If it varies per customer or per session, it stays in the SPA. Everything else can be built once and served from the CDN.</Text>
        </Stack>
        <Grid columns={{ base: 1, md: 2 }} gap="6" data-testid="boundary">
          <Stack gap="3">
            <HStack gap="2">
              <Box w="1" h="5" borderRadius="l1" bg="indigo.9" />
              <Text fontWeight="semibold">Known at build time: prerendered, visible early</Text>
            </HStack>
            <Stack as="ul" gap="2" ps="3">
              {BUILD_TIME.map((item) => (
                <Text as="li" key={item} color="fg.muted">
                  {item}
                </Text>
              ))}
            </Stack>
          </Stack>
          <Stack gap="3">
            <HStack gap="2">
              <Box w="1" h="5" borderRadius="l1" bg="green.9" />
              <Text fontWeight="semibold">Known only at runtime: live, gates usable</Text>
            </HStack>
            <Stack as="ul" gap="2" ps="3">
              {RUNTIME.map((item) => (
                <Text as="li" key={item} color="fg.muted">
                  {item}
                </Text>
              ))}
            </Stack>
          </Stack>
        </Grid>
      </Stack>
    </Stack>
  )
}
