import { Grid, Stack } from 'styled-system/jsx'
import { Card, Heading, Text } from '@/components/ui'
import type { StrategyCost } from '@/lib/costs'

/** Every option is valid, and none is free. */
export function CostsPanel({ costs }: { costs: StrategyCost[] }) {
  return (
    <Stack gap="4" data-testid="costs">
      <Stack gap="1">
        <Heading as="h2" textStyle="xl">
          What it costs
        </Heading>
        <Text color="fg.muted">
          Every option is valid, and none is free. The first cost is the customer's: the device time and the serial waits before the checkout appears and becomes usable. Infrastructure and engineering come next. The numbers come from your runs and from each variant's build report.
        </Text>
      </Stack>
      <Grid columns={{ base: 1, lg: 3 }} gap="4">
        {costs.map((cost) => (
          <Card.Root key={cost.strategy} data-strategy={cost.strategy}>
            <Card.Header>
              <Card.Title>{cost.title}</Card.Title>
              <Card.Description>{cost.verdict}</Card.Description>
            </Card.Header>
            <Card.Body>
              <Stack gap="3">
                {cost.lines.map((line) => (
                  <Stack gap="0.5" key={line.label}>
                    <Text textStyle="xs" color="fg.muted">
                      {line.label}
                    </Text>
                    <Text textStyle="sm" fontWeight="medium">
                      {line.value}
                    </Text>
                  </Stack>
                ))}
                <Text textStyle="sm">
                  <Text as="span" fontWeight="semibold">
                    Fits when:{' '}
                  </Text>
                  {cost.fits}
                </Text>
              </Stack>
            </Card.Body>
          </Card.Root>
        ))}
      </Grid>
    </Stack>
  )
}
