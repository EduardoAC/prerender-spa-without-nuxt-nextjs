import { Box, HStack, Stack } from 'styled-system/jsx'
import { Badge, Button, Heading, Table, Text } from '@/components/ui'
import { link } from '@/lib/links'
import { hrefFor, type Page } from '@/lib/route'
import { type Framework, type Strategy, VARIANTS } from '@/lib/variants'

export interface HomePageProps {
  /** The GitHub Pages build: no edge, so no SSR variants and no lab. */
  staticSite: boolean
  /** Result rows so far, from the race or the costs page's own measurement. */
  resultRows: number
}

const STRATEGIES: Array<{ strategy: Strategy; label: string }> = [
  { strategy: 'spa', label: 'SPA' },
  { strategy: 'ssg', label: 'SSG wrapper' },
  { strategy: 'ssr', label: 'SSR' },
]
const FRAMEWORKS: Array<{ framework: Framework; label: string }> = [
  { framework: 'vue', label: 'Vue' },
  { framework: 'react', label: 'React' },
]

interface Experiment {
  page: Exclude<Page, 'home'>
  title: string
  question: string
  body: string
  action: string
}

const EXPERIMENTS: Experiment[] = [
  {
    page: 'race',
    title: 'Side by side race',
    question: 'Which checkout appears first, and which one is usable first?',
    body: 'Every checkout you pick starts at the same moment, on the network you choose. Each card rates its Web Vitals and draws its start-up timeline, and the results stack on one time scale.',
    action: 'Open the race',
  },
  {
    page: 'lab',
    title: "Lab run: a slow phone's CPU, filmed",
    question: 'What does a slow phone show while it loads?',
    body: "A web page can't slow your CPU. The lab loads each checkout in its own Chromium with the CPU slowed down, and films the load frame by frame.",
    action: 'Open the lab',
  },
  {
    page: 'costs',
    title: 'What it costs',
    question: 'Who pays for each option, and in what?',
    body: "The customer's waiting time first, then infrastructure and engineering. Measure each checkout alone on that page, or bring your race results, next to each variant's build report.",
    action: 'See the costs',
  },
]

/** The front door: the six variants on one grid, then the experiments that compare them. */
export function HomePage({ staticSite, resultRows }: HomePageProps) {
  const writeUp = link('project.page')
  const status: Record<Experiment['page'], string> = {
    race: resultRows ? `${resultRows} result row${resultRows === 1 ? '' : 's'} so far` : 'Not run yet',
    lab: staticSite ? 'Not on GitHub Pages: clone the repository and run pnpm start' : 'Runs on your machine: pnpm start starts the lab',
    costs: resultRows ? 'Filled in from your results' : 'Not measured yet',
  }
  return (
    <Stack gap="10" data-testid="home">
      <Stack gap="4">
        <Heading as="h1" textStyle="4xl">
          SPA vs SSG vs SSR, side by side
        </Heading>
        <Text textStyle="lg" color="fg.muted" maxW="3xl">
          One fictional checkout, Prerender Pay, built six ways. The SSG wrapper prerenders each SPA as it is, without Nuxt or Next.js; the SSR versions are the same checkout
          rebuilt in Nuxt and Next.js. Every option is valid, and none is free: the experiments below show what each one costs, and who pays.
        </Text>
        <HStack>
          <Button asChild>
            <a href={writeUp.href}>Read the full write-up on eduardoac.dev</a>
          </Button>
        </HStack>
      </Stack>

      {/* On a phone the grid scrolls sideways by itself, not the page. */}
      <Box overflowX="auto">
      <Table.Root variant="surface" data-testid="variant-grid">
        <Table.Caption>
          The same checkout, the same components and theme. Only the rendering strategy changes{staticSite ? '; this copy serves the four static variants' : ''}.
        </Table.Caption>
        <Table.Head>
          <Table.Row>
            <Table.Header>
              <Text as="span" srOnly>
                Framework
              </Text>
            </Table.Header>
            {STRATEGIES.map(({ strategy, label }) => (
              <Table.Header key={strategy} scope="col">
                {label}
              </Table.Header>
            ))}
          </Table.Row>
        </Table.Head>
        <Table.Body>
          {FRAMEWORKS.map(({ framework, label }) => (
            <Table.Row key={framework}>
              <Table.Header scope="row">{label}</Table.Header>
              {STRATEGIES.map(({ strategy }) => {
                const variant = VARIANTS.find((v) => v.framework === framework && v.strategy === strategy)!
                const missing = staticSite && strategy === 'ssr'
                return (
                  <Table.Cell key={strategy} data-variant={variant.id} verticalAlign="top">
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
        </Table.Body>
      </Table.Root>
      </Box>

      <Stack gap="6">
        <Heading as="h2" textStyle="2xl">
          Compare them three ways
        </Heading>
        <Stack gap="8" data-testid="experiments">
          {EXPERIMENTS.map((experiment) => {
            const open = !(staticSite && experiment.page === 'lab')
            return (
              <HStack key={experiment.page} gap="6" justify="space-between" alignItems="flex-end" flexWrap="wrap" data-experiment={experiment.page}>
                <Stack gap="2" flex="1" minW="xs" maxW="3xl">
                  <Heading as="h3" textStyle="lg">
                    {experiment.title}
                  </Heading>
                  <Text fontWeight="medium">{experiment.question}</Text>
                  <Text textStyle="sm" color="fg.muted">
                    {experiment.body}
                  </Text>
                  <HStack>
                    <Badge variant="outline" data-testid={`status-${experiment.page}`}>
                      {status[experiment.page]}
                    </Badge>
                  </HStack>
                </Stack>
                {open && (
                  <Button asChild variant="outline">
                    <a href={hrefFor(experiment.page)}>{experiment.action}</a>
                  </Button>
                )}
              </HStack>
            )
          })}
        </Stack>
      </Stack>
    </Stack>
  )
}
