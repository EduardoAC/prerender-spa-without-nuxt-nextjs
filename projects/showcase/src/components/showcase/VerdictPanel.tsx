import { useMemo } from 'react'
import { Grid, Stack } from 'styled-system/jsx'
import { Card, Text } from '@/components/ui'
import type { VariantSummary } from '@/lib/stats'
import { runVerdict } from '@/lib/verdict'

const FRAMEWORK_LABEL = { vue: 'Vue', react: 'React' } as const

/**
 * The run in the customer's terms, above the numbers: which checkout showed the
 * form first, which let the customer pay first, and what each strategy traded
 * against its SPA. The sentences come from the medians (src/lib/verdict.ts).
 */
export function VerdictPanel({ summaries, empty }: { summaries: VariantSummary[]; empty: string }) {
  const verdict = useMemo(() => runVerdict(summaries), [summaries])
  return (
    <Card.Root variant="elevated" data-testid="verdict">
      <Card.Header>
        <Card.Title>What this run means for the customer</Card.Title>
        <Card.Description>
          Two moments decide how fast a checkout feels: when the customer sees the payment form (LCP), and when tapping Pay works (Ready). In between, the form is on screen but
          doesn&apos;t respond yet. From the medians below; a difference within the runs&apos; own spread (P90 − median) reads as about the same.
        </Card.Description>
      </Card.Header>
      <Card.Body>
        {verdict ? (
          <Stack gap="5">
            <Grid columns={{ base: 1, lg: verdict.frameworks.length > 1 ? 2 : 1 }} gap="6">
              {verdict.frameworks.map((framework) => (
                <Stack key={framework.framework} gap="2" data-framework={framework.framework}>
                  <Text fontWeight="semibold">{FRAMEWORK_LABEL[framework.framework]}</Text>
                  <Stack as="ul" gap="1.5" ps="4">
                    {framework.sentences.map((sentence) => (
                      <Text as="li" key={sentence} textStyle="sm">
                        {sentence}
                      </Text>
                    ))}
                  </Stack>
                </Stack>
              ))}
            </Grid>
            {verdict.notes.map((note) => (
              <Text key={note} textStyle="sm" color="fg.muted" data-testid="verdict-note">
                {note}
              </Text>
            ))}
          </Stack>
        ) : (
          <Text color="fg.muted">{empty}</Text>
        )}
      </Card.Body>
    </Card.Root>
  )
}
