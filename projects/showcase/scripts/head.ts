// Writes the author tags and JSON-LD into index.html from contract/links.json,
// so no URL is hand-written (CLAUDE.md Rule 6). The author's `sameAs` is the
// GitHub profile only: no social networks.
import type { Plugin } from 'vite'
import links from '../src/contract/links.json' with { type: 'json' }

export function headTags(): string {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    name: 'prerender-spa-without-nuxt-nextjs',
    description: 'How to prerender an existing Vue or React single-page app (SSG), without migrating to Nuxt or Next.js, compared side by side with the SPA and with SSR.',
    url: links.project.page.url,
    codeRepository: links.project.repo.url,
    programmingLanguage: ['TypeScript', 'Vue', 'React'],
    keywords: 'static site generation, SSG, prerendering, existing SPA, without Nuxt, without Next.js, vite-ssg, SSR comparison, LCP, Core Web Vitals, CloudFront Functions',
    license: 'https://opensource.org/licenses/MIT',
    author: { '@type': 'Person', name: links.author.name, url: links.author.site.url, sameAs: [links.author.github.url] },
  }
  return [
    `<meta name="author" content="${links.author.name}" />`,
    `<link rel="author" href="${links.author.about.url}" />`,
    `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
}

export const head = (): Plugin => ({
  name: 'prerender-pay-showcase-head',
  transformIndexHtml: (html) => html.replace('<!-- prerender-pay:head -->', headTags()),
})
