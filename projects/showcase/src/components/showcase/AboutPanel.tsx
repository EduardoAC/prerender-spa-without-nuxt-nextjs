import { Stack } from 'styled-system/jsx'
import { Button, Card, Text } from '@/components/ui'
import { ABOUT_LINKS, link, TALK } from '@/lib/links'

const talkDate = new Date(`${TALK.date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function AboutPanel() {
  const writeUp = link('project.page')
  return (
    <Card.Root data-testid="about">
      <Card.Header>
        <Card.Title>About this demo</Card.Title>
        <Card.Description>
          One fictional multi-market checkout, Prerender Pay, built six ways: a Vue and a React SPA, an SSG wrapper around each (no rewrite of the SPA), and the same checkout in
          Nuxt and Next.js. It backs the talk “{TALK.title}”, {TALK.event}, {talkDate}.
        </Card.Description>
      </Card.Header>
      <Card.Body>
        <Stack gap="2" alignItems="flex-start">
          <Button asChild>
            <a href={writeUp.href}>Read the full write-up on eduardoac.dev</a>
          </Button>
          {ABOUT_LINKS.filter((item) => item.href !== writeUp.href).map((item) => (
            <Button asChild variant="plain" size="sm" key={item.href}>
              <a href={item.href}>{item.title}</a>
            </Button>
          ))}
          <Text textStyle="xs" color="fg.muted">
            CPU throttling can't be set from a page. For a lower-end device, open Chrome DevTools → Performance and pick a 4× CPU slowdown, or run pnpm run measure for reproducible
            numbers with network and CPU throttling.
          </Text>
        </Stack>
      </Card.Body>
    </Card.Root>
  )
}
