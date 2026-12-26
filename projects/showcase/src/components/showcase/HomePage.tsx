import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { Badge, Button, Card, Heading, Table, Text } from '@/components/ui'
import { LoadSketch } from '@/components/showcase/LoadSketch'
import { MetricGuide } from '@/components/showcase/MetricGuide'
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
  /** What the customer looks at before the form appears. */
  before: string
  visible: string
  /** What the customer finds between seeing the form and being able to pay. */
  between: string
  usable: string
  pays: string
}

// Directional, from docs/PROJECT-BRIEF.md §5: what each one is expected to
// show. The race and the lab measure what it actually does.
const STRATEGIES: StrategyInfo[] = [
  {
    strategy: 'spa',
    label: 'SPA',
    what: 'Single-page app. One build for every market; the browser works out the country, language and payment methods after the page arrives.',
    before: 'A blank frame, then a placeholder (a skeleton) while the start-up steps run one after another',
    visible: 'Only once every start-up step is done',
    between: 'No wait: the form appears already working',
    usable: 'At the same moment the form appears',
    pays: 'The customer, in waiting time: every network round trip hurts far-away customers most',
  },
  {
    strategy: 'ssg',
    label: 'SSG wrapper',
    what: 'Static site generation. The same SPA, unchanged, with its HTML built ahead of time for every market × locale × journey.',
    before: 'A blank frame, only until the page arrives from the CDN nearby',
    visible: 'As soon as the page arrives',
    between: 'The form, disabled, while the same live data loads: taps do nothing yet',
    usable: 'About when the SPA is: it waits for the same live data',
    pays: 'The team: a page to build per market × locale × journey, and the handoff from the static page to the live app',
  },
  {
    strategy: 'ssr',
    label: 'SSR',
    what: 'Server-side rendering. The checkout rebuilt in Nuxt and Next.js, with a server building the HTML for every visit.',
    before: 'A blank frame while a server builds the page for this visit',
    visible: 'Early, once the server has built the page',
    between: "The form, which doesn't respond until its JavaScript has taken it over",
    usable: 'Last: after the JavaScript attaches to the page (hydration) and the host app replies',
    pays: 'Infrastructure: a server working on every visit, and a rebuild of the journeys',
  },
]

const FRAMEWORKS: Array<{ framework: Framework; label: string }> = [
  { framework: 'vue', label: 'Vue' },
  { framework: 'react', label: 'React' },
]

// In the order the customer lives them, then who carries the cost.
const TRADE_OFFS: Array<{ key: 'before' | 'visible' | 'between' | 'usable' | 'pays'; label: string }> = [
  { key: 'before', label: 'Before the form, the customer sees' },
  { key: 'visible', label: 'The customer sees the form' },
  { key: 'between', label: 'Then, until Pay works' },
  { key: 'usable', label: 'Tapping Pay works' },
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
    body: 'The lab slows the CPU down the way a low-end phone is slow, and films each checkout loading, frame by frame, on one time axis.',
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

// Why the demo is a checkout: what makes its first seconds matter, in plain words.
const WHY_CHECKOUT: Array<{ title: string; body: string }> = [
  {
    title: "It's where the customer pays",
    body: 'A blank page, or a form that ignores the first tap on Pay, costs real payments. Every second before the form works is a customer deciding whether to wait.',
  },
  {
    title: 'It runs inside other apps',
    body: "Websites and Android and iOS apps show it in a frame (an iframe or WebView), and it has to ask the app it's in, the host, for its settings before it can start.",
  },
  {
    title: 'One build serves every market',
    body: 'Every market (country), locale (language) and journey (deposit or withdrawal) runs the same code, which works out which one it is in the browser, one network round trip after another. Far from the servers, on a slow phone, each of those waits grows.',
  },
]

const BUILD_TIME = ['Market (country) and locale (language)', 'Journey: deposit or withdrawal', 'Translations and theme', 'Where each payment method goes on the page']
const RUNTIME = ['Who the customer is, and their balance', 'Feature flags and experiments', 'Which payment methods this customer may use', 'The host app: web, Android or iOS']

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
        <Grid columns={{ base: 1, lg: 12 }} gap={{ base: '10', lg: '16' }} alignItems="start">
        <Stack gap="6" gridColumn={{ base: 'auto', lg: 'span 7' }}>
          <Heading as="h1" textStyle={{ base: '4xl', md: '6xl' }}>
            Prerender the SPA you already have, without Nuxt or Next.js
          </Heading>
          <Text textStyle={{ base: 'lg', md: 'xl' }} color="fg.muted" maxW="3xl">
            A single-page app (SPA) sends the browser an empty page, then builds the checkout with JavaScript, one step after another. Prerendering, or static site generation
            (SSG), builds that page ahead of time, from the same code, so the customer sees it at once. This demo runs one fictional checkout, Prerender Pay, six ways, so you can
            see what that buys and what it costs.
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

        <Stack as="aside" gap="5" gridColumn={{ base: 'auto', lg: 'span 5' }} pt={{ base: '0', lg: '3' }} data-testid="why-checkout">
          <Heading as="h2" textStyle="xl">
            Why a checkout?
          </Heading>
          {WHY_CHECKOUT.map((fact) => (
            <Stack key={fact.title} gap="1">
              <Text fontWeight="semibold">{fact.title}</Text>
              <Text textStyle="sm" color="fg.muted">
                {fact.body}
              </Text>
            </Stack>
          ))}
        </Stack>
        </Grid>

        <Card.Root variant="elevated">
          <Card.Header>
            <Card.Title>One checkout load, three ways</Card.Title>
            <Card.Description>
              Two moments matter: when the customer can see the payment form, and when tapping Pay actually works. This sketch follows the shape of the repository&apos;s
              measured run of the Vue checkouts on a slow phone and network; the race measures yours.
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
            The SSG wrapper makes the checkout visible early, but not usable early: it still waits for the same live data before Pay works. It's worth it when what the customer
            first sees is predictable per market, locale and journey, so the page can be built before anyone asks for it.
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

        {/* Below lg, a card per strategy: the same content, read top to bottom instead of scrolled sideways. */}
        <Stack gap="4" hideFrom="lg" data-testid="variant-cards">
          {STRATEGIES.map((info) => (
            <Card.Root key={info.strategy} variant="outline" data-strategy={info.strategy}>
              <Card.Header>
                <Card.Title>{info.label}</Card.Title>
                <Card.Description>{info.what}</Card.Description>
              </Card.Header>
              <Card.Body>
                <Stack gap="5">
                  <Grid columns={{ base: 1, sm: 2 }} gap="3">
                    {FRAMEWORKS.map(({ framework }) => {
                      const variant = VARIANTS.find((v) => v.framework === framework && v.strategy === info.strategy)!
                      const missing = staticSite && info.strategy === 'ssr'
                      return (
                        <Stack key={framework} gap="0.5">
                          <Text textStyle="sm" fontWeight="semibold" color={missing ? 'fg.muted' : 'fg.default'}>
                            {variant.label}
                          </Text>
                          <Text textStyle="sm" color="fg.muted">
                            {missing ? 'Needs a server: clone the repository and run pnpm start' : variant.how}
                          </Text>
                        </Stack>
                      )
                    })}
                  </Grid>
                  <Grid as="dl" columns={{ base: 1, md: 3 }} gap={{ base: '3', md: '5' }}>
                    {TRADE_OFFS.map(({ key, label }) => (
                      <Stack key={key} gap="0.5">
                        <Text as="dt" textStyle="xs" fontWeight="medium" color="fg.subtle">
                          {label}
                        </Text>
                        <Text as="dd" textStyle="sm">
                          {info[key]}
                        </Text>
                      </Stack>
                    ))}
                  </Grid>
                </Stack>
              </Card.Body>
            </Card.Root>
          ))}
        </Stack>

        <Box hideBelow="lg">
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

      {/* What the numbers on the race's cards mean to the person paying. */}
      <Stack gap="6">
        <Stack gap="2" maxW="3xl">
          <Heading as="h2" textStyle={{ base: '2xl', md: '3xl' }}>
            What the customer feels, number by number
          </Heading>
          <Text color="fg.muted">
            How fast a checkout feels isn&apos;t one number. Each card in the race shows these, in the order a customer meets them. Prerendering moves the first ones: the customer
            sees the form sooner. Fewer bytes to download and fewer waits in a row move Ready: Pay works sooner.
          </Text>
        </Stack>
        <MetricGuide />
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
          <Text color="fg.muted">The rule of thumb: if it varies per customer or per visit, it stays in the SPA. Everything else can be built once and served from the CDN, the network of servers that already delivers the app's files.</Text>
        </Stack>
        <Grid columns={{ base: 1, md: 2 }} gap="6" data-testid="boundary">
          <Stack gap="3">
            <HStack gap="2">
              <Box w="1" h="5" borderRadius="l1" bg="indigo.9" />
              <Text fontWeight="semibold">Known before anyone visits: built into the page, seen at once</Text>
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
              <Text fontWeight="semibold">Known only when the customer arrives: fetched live, decides when Pay works</Text>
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
