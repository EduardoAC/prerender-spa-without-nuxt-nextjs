// The showcase's pages, addressed by the URL hash (#/race, #/lab, #/costs), so
// they work wherever the showcase is served: behind the edge at / and as plain
// files on GitHub Pages, where nothing rewrites a path to index.html.

export type Page = 'home' | 'race' | 'lab' | 'costs'

export interface PageInfo {
  page: Page
  /** The page's name in the navigation. */
  nav: string
  /** Its heading, and the start of the document title. */
  title: string
}

export const PAGES: PageInfo[] = [
  { page: 'home', nav: 'Home', title: 'SPA vs SSG vs SSR, side by side' },
  { page: 'race', nav: 'Side by side race', title: 'Side by side race' },
  { page: 'lab', nav: 'Lab run', title: "Lab run: a slow phone's CPU, filmed" },
  { page: 'costs', nav: 'What it costs', title: 'What it costs' },
]

/** The pages a site has: the lab needs the local lab server, so the static build has none. */
export const pagesFor = (staticSite: boolean): PageInfo[] => (staticSite ? PAGES.filter((p) => p.page !== 'lab') : PAGES)

/** The page a hash names; anything else, or a page this site doesn't have, is the home page. */
export function parseRoute(hash: string, staticSite: boolean): Page {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0]
  return pagesFor(staticSite).find((p) => p.page === name && p.page !== 'home')?.page ?? 'home'
}

export const hrefFor = (page: Page): string => (page === 'home' ? '#/' : `#/${page}`)

/** The document title of a page: the home page keeps the full, searchable one from index.html. */
export const documentTitle = (page: Page, homeTitle: string): string =>
  page === 'home' ? homeTitle : `${PAGES.find((p) => p.page === page)!.title}: SPA vs SSG vs SSR, side by side`
