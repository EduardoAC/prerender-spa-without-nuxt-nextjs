import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { Text } from '@/components/ui'

// The home page's picture of the one idea: when each kind of checkout becomes
// visible, and when it becomes usable. A sketch on 20 columns (50 ms each),
// drawn to the shape of the committed measure run of the Vue checkouts (results/2026-12-25T1924.md:
// 4× CPU slowdown, slow 4G, high latency, cold cache). The race measures it for real.

/** Columns, so 20 is the end of the sketch. */
interface Step {
  label: string
  from: number
  to: number
}

interface Load {
  id: string
  name: string
  /** What it is, for someone who hasn't met the term, and what that means for the customer. */
  definition: string
  steps: Step[]
  visible: number
  usable: number
}

const HOST_AND_LIVE_DATA = "Ask the host app for its settings, then fetch the customer's details and payment options"

const LOADS: Load[] = [
  {
    id: 'spa',
    name: 'SPA, single-page app',
    definition: 'The browser builds the checkout with JavaScript after an empty page arrives. The form appears only once it already works.',
    steps: [
      { label: 'An empty page arrives', from: 0, to: 1 },
      { label: "Download and start the app's JavaScript, show a placeholder", from: 1, to: 10 },
      { label: HOST_AND_LIVE_DATA, from: 10, to: 13 },
      { label: 'Download the code for the payment form, then show it', from: 13, to: 15 },
    ],
    visible: 15,
    usable: 15,
  },
  {
    id: 'ssg',
    name: 'SSG wrapper, static site generation',
    definition: 'The same SPA, with its page built ahead of time. The form arrives in the page itself, but Pay waits for the same live data.',
    steps: [
      { label: 'A page arrives with the form already in it', from: 0, to: 4 },
      { label: 'Download and start the same JavaScript', from: 4, to: 12 },
      { label: HOST_AND_LIVE_DATA, from: 12, to: 14 },
      { label: 'Swap the built form for the live one', from: 14, to: 16 },
    ],
    visible: 4,
    usable: 16,
  },
  {
    id: 'ssr',
    name: 'SSR, server-side rendering',
    definition: 'A server builds the page for every visit, with Nuxt or Next.js. The form shows early, and works only after the JavaScript takes it over.',
    steps: [
      { label: 'A server builds the page for this visit', from: 0, to: 2 },
      { label: 'The page streams in', from: 2, to: 6 },
      { label: 'Download the JavaScript, attach it to the page (hydration), ask the host app for its settings', from: 6, to: 20 },
    ],
    visible: 6,
    usable: 20,
  },
]

const line = (column: number) => column + 1

function LoadRow({ load }: { load: Load }) {
  const together = load.visible === load.usable
  return (
    <Grid columns={{ base: 1, md: 4 }} gap={{ base: '3', md: '6' }} alignItems="start" data-sketch={load.id}>
      <Stack gap="1" pt={{ base: '0', md: '5' }}>
        <Text fontWeight="semibold">{load.name}</Text>
        <Text textStyle="sm" color="fg.muted">
          {load.definition}
        </Text>
      </Stack>

      <Stack gridColumn={{ base: 'auto', md: 'span 3' }} gap="3">
        <Grid columns={20} columnGap="0" rowGap="1.5" aria-hidden>
          {/* Row 1: what the customer gets, over the mark where they get it. */}
          {together ? (
            <Text gridRow="1" gridColumnStart="1" gridColumnEnd={line(load.usable)} textAlign="end" textStyle="xs" fontWeight="semibold" color="green.11" whiteSpace="nowrap">
              Seen, and Pay works
            </Text>
          ) : (
            <>
              <Text gridRow="1" gridColumnStart={line(load.visible)} gridColumnEnd="-1" textStyle="xs" fontWeight="semibold" color="indigo.11" whiteSpace="nowrap" ps="1">
                Seen
              </Text>
              <Text gridRow="1" gridColumnStart="1" gridColumnEnd={line(load.usable)} textAlign="end" textStyle="xs" fontWeight="semibold" color="green.11" whiteSpace="nowrap">
                Pay works
              </Text>
            </>
          )}

          {/* Row 2: the start-up steps, numbered as in the list below, then the marks. */}
          <Box gridRow="2" gridColumn="1 / -1" h="7" borderRadius="l2" bg="gray.2" />
          {load.steps.map((step, index) => (
            <HStack
              key={step.label}
              gridRow="2"
              gridColumnStart={line(step.from)}
              gridColumnEnd={line(step.to)}
              h="7"
              justify="center"
              bg={index % 2 === 0 ? 'gray.6' : 'gray.8'}
              borderStartRadius={index === 0 ? 'l2' : undefined}
              title={step.label}
            >
              <Text textStyle="xs" fontWeight="semibold" color="gray.12">
                {index + 1}
              </Text>
            </HStack>
          ))}
          {!together && (
            <Box gridRow="2" gridColumnStart={line(load.visible - 1)} gridColumnEnd={line(load.visible)} justifySelf="end" w="1" h="7" bg="indigo.9" borderRadius="l1" />
          )}
          <Box gridRow="2" gridColumnStart={line(load.usable - 1)} gridColumnEnd={line(load.usable)} justifySelf="end" w="1" h="7" bg="green.9" borderRadius="l1" />

          {/* Row 3: the wait between seeing the form and being able to pay. */}
          <Box gridRow="3" gridColumn="1 / -1" h="1.5" />
          {!together && <Box gridRow="3" gridColumnStart={line(load.visible)} gridColumnEnd={line(load.usable)} h="1.5" bg="amber.9" borderRadius="l1" />}
        </Grid>

        {/* The steps in words: they happen in this order, so they're numbered. */}
        <Stack as="ol" gap="1">
          {load.steps.map((step, index) => (
            <HStack as="li" key={step.label} gap="2" alignItems="baseline">
              <Text as="span" textStyle="xs" fontWeight="semibold" color="fg.subtle" aria-hidden>
                {index + 1}
              </Text>
              <Text as="span" textStyle="sm" color="fg.muted">
                {step.label}
              </Text>
            </HStack>
          ))}
        </Stack>
      </Stack>
    </Grid>
  )
}

/** SPA, SSG wrapper and SSR, one load each, on one time scale. */
export function LoadSketch() {
  return (
    <Stack gap="8" data-testid="load-sketch">
      {/* Read by screen readers instead of the bars, which are aria-hidden; the step lists are read as they are. */}
      <Text srOnly>
        On the same one-second scale: the SPA shows its form at about three quarters of a second, and Pay works at once. The SSG wrapper shows the form at a fifth of a second,
        and Pay works about when the SPA&apos;s does. SSR shows the form at about a third of a second, and Pay works last, at one second.
      </Text>
      {LOADS.map((load) => (
        <LoadRow key={load.id} load={load} />
      ))}
      <Stack gap="5">
        {/* The time scale, under the bars only. */}
        <Grid columns={{ base: 1, md: 4 }} gap={{ base: '2', md: '6' }} aria-hidden>
          <Box hideBelow="md" />
          <HStack gridColumn={{ base: 'auto', md: 'span 3' }} justify="space-between">
            <Text textStyle="xs" color="fg.subtle">
              0 s
            </Text>
            <Text textStyle="xs" color="fg.subtle">
              0.5 s
            </Text>
            <Text textStyle="xs" color="fg.subtle">
              1 s
            </Text>
          </HStack>
        </Grid>
        <HStack gap="5" flexWrap="wrap" aria-hidden>
          <HStack gap="1.5">
            <Box w="3" h="3" borderRadius="l1" bg="gray.6" />
            <Text textStyle="xs" color="fg.muted">
              Start-up steps, in order
            </Text>
          </HStack>
          <HStack gap="1.5">
            <Box w="1" h="3" borderRadius="l1" bg="indigo.9" />
            <Text textStyle="xs" color="fg.muted">
              Seen: the payment form is on screen (LCP, Largest Contentful Paint)
            </Text>
          </HStack>
          <HStack gap="1.5">
            <Box w="1" h="3" borderRadius="l1" bg="green.9" />
            <Text textStyle="xs" color="fg.muted">
              Pay works: tapping it does something (the demo&apos;s Ready mark)
            </Text>
          </HStack>
          <HStack gap="1.5">
            <Box w="3" h="1.5" borderRadius="l1" bg="amber.9" />
            <Text textStyle="xs" color="fg.muted">
              On screen, but tapping Pay does nothing yet
            </Text>
          </HStack>
        </HStack>
      </Stack>
    </Stack>
  )
}
