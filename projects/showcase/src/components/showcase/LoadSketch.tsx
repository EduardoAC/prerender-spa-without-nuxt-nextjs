import { Box, Grid, HStack, Stack } from 'styled-system/jsx'
import { Text } from '@/components/ui'

// The home page's picture of the one idea: when each kind of checkout becomes
// visible, and when it becomes usable. A sketch on 20 columns (50 ms each),
// drawn to the shape of a lab run of the Vue checkouts (results/2026-12-25T1924.md:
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
  steps: Step[]
  visible: number
  usable: number
  note: string
}

const LOADS: Load[] = [
  {
    id: 'spa',
    name: 'SPA',
    steps: [
      { label: 'Empty HTML', from: 0, to: 1 },
      { label: 'Entry JS, then a skeleton', from: 1, to: 10 },
      { label: 'Host handshake and live calls', from: 10, to: 13 },
      { label: 'Payment method chunk', from: 13, to: 15 },
    ],
    visible: 15,
    usable: 15,
    note: 'Blank, then a skeleton. The form shows up once it already works.',
  },
  {
    id: 'ssg',
    name: 'SSG wrapper',
    steps: [
      { label: 'Prerendered HTML with the form', from: 0, to: 4 },
      { label: 'Entry JS', from: 4, to: 12 },
      { label: 'Host handshake and live calls', from: 12, to: 14 },
      { label: 'Client upgrade', from: 14, to: 16 },
    ],
    visible: 4,
    usable: 16,
    note: 'The form is in the first HTML response. It works after the same live calls as the SPA.',
  },
  {
    id: 'ssr',
    name: 'SSR',
    steps: [
      { label: 'Server render, per request', from: 0, to: 2 },
      { label: 'Streamed HTML', from: 2, to: 6 },
      { label: 'Entry JS, hydration and host handshake', from: 6, to: 20 },
    ],
    visible: 6,
    usable: 20,
    note: 'Early HTML from a server that renders every request, then hydration before it works.',
  },
]

const line = (column: number) => column + 1

function LoadRow({ load }: { load: Load }) {
  const together = load.visible === load.usable
  return (
    <Grid columns={{ base: 1, md: 4 }} gap={{ base: '2', md: '6' }} alignItems="start" data-sketch={load.id}>
      <Stack gap="1" pt={{ base: '0', md: '5' }}>
        <Text fontWeight="semibold">{load.name}</Text>
        <Text textStyle="sm" color="fg.muted">
          {load.note}
        </Text>
      </Stack>

      <Grid gridColumn={{ base: 'auto', md: 'span 3' }} columns={20} columnGap="0" rowGap="1.5" aria-hidden>
        {/* Row 1: what the customer gets, over the mark where they get it. */}
        {together ? (
          <Text gridRow="1" gridColumnStart="1" gridColumnEnd={line(load.usable)} textAlign="end" textStyle="xs" fontWeight="semibold" color="green.11" whiteSpace="nowrap">
            Visible and usable
          </Text>
        ) : (
          <>
            <Text gridRow="1" gridColumnStart={line(load.visible)} gridColumnEnd="-1" textStyle="xs" fontWeight="semibold" color="indigo.11" whiteSpace="nowrap" ps="1">
              Visible
            </Text>
            <Text gridRow="1" gridColumnStart="1" gridColumnEnd={line(load.usable)} textAlign="end" textStyle="xs" fontWeight="semibold" color="green.11" whiteSpace="nowrap">
              Usable
            </Text>
          </>
        )}

        {/* Row 2: the start-up steps, then the marks. */}
        <Box gridRow="2" gridColumn="1 / -1" h="7" borderRadius="l2" bg="gray.2" />
        {load.steps.map((step, index) => (
          <Box
            key={step.label}
            gridRow="2"
            gridColumnStart={line(step.from)}
            gridColumnEnd={line(step.to)}
            h="7"
            bg={index % 2 === 0 ? 'gray.6' : 'gray.8'}
            borderStartRadius={index === 0 ? 'l2' : undefined}
            title={step.label}
          />
        ))}
        {!together && (
          <Box gridRow="2" gridColumnStart={line(load.visible - 1)} gridColumnEnd={line(load.visible)} justifySelf="end" w="1" h="7" bg="indigo.9" borderRadius="l1" />
        )}
        <Box gridRow="2" gridColumnStart={line(load.usable - 1)} gridColumnEnd={line(load.usable)} justifySelf="end" w="1" h="7" bg="green.9" borderRadius="l1" />

        {/* Row 3: the wait between seeing the form and being able to use it. */}
        <Box gridRow="3" gridColumn="1 / -1" h="1.5" />
        {!together && <Box gridRow="3" gridColumnStart={line(load.visible)} gridColumnEnd={line(load.usable)} h="1.5" bg="amber.9" borderRadius="l1" />}
      </Grid>
    </Grid>
  )
}

/** SPA, SSG wrapper and SSR, one load each, on one time scale. */
export function LoadSketch() {
  return (
    <Stack gap="6" data-testid="load-sketch">
      {/* Read by screen readers instead of the bars, which are aria-hidden. */}
      <Text srOnly>
        The SPA shows nothing usable until its start-up chain finishes, then shows a form that already works. The SSG wrapper shows the form from its first HTML response, a
        fifth of the way in, and it works about when the SPA does. SSR shows HTML early, from a server, and works last, after hydration.
      </Text>
      {LOADS.map((load) => (
        <LoadRow key={load.id} load={load} />
      ))}
      {/* The time scale, under the bars only. */}
      <Grid columns={{ base: 1, md: 4 }} gap={{ base: '2', md: '6' }} mt="-3" aria-hidden>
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
            Start-up steps
          </Text>
        </HStack>
        <HStack gap="1.5">
          <Box w="1" h="3" borderRadius="l1" bg="indigo.9" />
          <Text textStyle="xs" color="fg.muted">
            Visible: the customer sees the form (LCP)
          </Text>
        </HStack>
        <HStack gap="1.5">
          <Box w="1" h="3" borderRadius="l1" bg="green.9" />
          <Text textStyle="xs" color="fg.muted">
            Usable: the customer can pay (Ready)
          </Text>
        </HStack>
        <HStack gap="1.5">
          <Box w="3" h="1.5" borderRadius="l1" bg="amber.9" />
          <Text textStyle="xs" color="fg.muted">
            Seen but not usable yet
          </Text>
        </HStack>
      </HStack>
    </Stack>
  )
}
