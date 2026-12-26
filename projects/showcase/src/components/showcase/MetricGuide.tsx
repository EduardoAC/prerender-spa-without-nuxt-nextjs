import { Grid, Stack } from 'styled-system/jsx'
import { Text } from '@/components/ui'

interface MetricMeaning {
  metric: string
  name: string
  /** What the customer experiences at that moment, in plain words. */
  customer: string
  /** Which rendering strategy moves it, and why. */
  strategies: string
}

// In load order, then responsiveness and stability. The strategy lines are the
// directional expectations of docs/PROJECT-BRIEF.md §5; the race measures them.
const MEANINGS: MetricMeaning[] = [
  {
    metric: 'TTFB',
    name: 'Time to First Byte',
    customer: 'Nothing yet. The frame is blank while the first byte of the page travels.',
    strategies: 'Low for the SPA and the SSG wrapper: a file from the CDN edge nearby. Higher for SSR: a server, farther away, builds the page for every visit.',
  },
  {
    metric: 'FCP',
    name: 'First Contentful Paint',
    customer: 'Something appears, and the wait stops looking broken.',
    strategies: 'The SSG wrapper and SSR paint the form itself. The SPA paints a placeholder (a skeleton), because its form needs every start-up step first.',
  },
  {
    metric: 'LCP',
    name: 'Largest Contentful Paint',
    customer: 'The customer sees the payment form.',
    strategies: 'The SSG wrapper first: the form is in the page. SSR next, once its server has answered. The SPA last.',
  },
  {
    metric: 'Ready',
    name: "This demo's own mark",
    customer: 'Tapping Pay works: the form has live data and its handlers.',
    strategies: 'About the same for the SPA and the SSG wrapper, which wait for the same live data. Prerendering doesn’t move it; fewer bytes and fewer waits in a row do.',
  },
  {
    metric: 'LCP → Ready',
    name: 'The gap',
    customer: "The form is on screen but doesn't respond yet. A short gap feels fast; a long one feels broken.",
    strategies: "None for the SPA: its form appears already working. The SSG wrapper keeps its prerendered form disabled until then, so a tap can't act on build-time data. SSR waits for hydration.",
  },
  {
    metric: 'TBT',
    name: 'Total Blocking Time',
    customer: 'The phone is too busy running JavaScript to react.',
    strategies: 'Grows with the JavaScript each checkout runs at start-up. It shows most on a slow CPU, as in the lab, which reports it for each load.',
  },
  {
    metric: 'INP',
    name: 'Interaction to Next Paint',
    customer: 'How quickly a tap shows a response, once the customer uses the form.',
    strategies: 'Measured when you interact with a checkout. It depends on the work behind each tap more than on the rendering strategy.',
  },
  {
    metric: 'CLS',
    name: 'Cumulative Layout Shift',
    customer: "Whether the page jumps under the customer's finger.",
    strategies: 'Low while each part of the page keeps the space it was given. A prerendered page can shift when the live render replaces it, if the two differ.',
  },
]

/** What each number on the cards means to the person paying, and which strategy moves it. */
export function MetricGuide() {
  return (
    <Grid columns={{ base: 1, md: 2, xl: 4 }} gap="6" data-testid="metric-guide">
      {MEANINGS.map((meaning) => (
        <Stack key={meaning.metric} gap="1" data-metric={meaning.metric}>
          <Text fontWeight="semibold">
            {meaning.metric}{' '}
            <Text as="span" textStyle="sm" fontWeight="normal" color="fg.muted">
              {meaning.name}
            </Text>
          </Text>
          <Text textStyle="sm">{meaning.customer}</Text>
          <Text textStyle="sm" color="fg.muted">
            {meaning.strategies}
          </Text>
        </Stack>
      ))}
    </Grid>
  )
}
