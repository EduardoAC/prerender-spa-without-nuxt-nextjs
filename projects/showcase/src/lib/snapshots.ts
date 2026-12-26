// Filming without a recording, for the in-browser lab: the checkout is on this
// page's origin, so the page can read its document. On every animation frame in
// which the checkout's DOM changed, it keeps a copy of the DOM (a deep clone,
// cheap enough to do while it loads), with the frame's time. After the load,
// each copy is drawn as a picture: the DOM and the checkout's CSS in an SVG
// <foreignObject>, at the local lab's 412 × 915 viewport, scaled to 206 × 458.
//
// It needs no permission and works where tab recording doesn't, but it draws the
// page as its DOM describes it, not the pixels on screen: the same content and
// layout, without what only paint shows (a half-loaded image, a caret). A copy
// from before the checkout's first paint is dropped, since the screen showed
// nothing yet; the first paint takes the last copy before it.
import { FILM_HEIGHT, FILM_WIDTH, type Shot } from './film'

/** The checkout's viewport in the lab, drawn at half size in the strips. */
const VIEWPORT_WIDTH = FILM_WIDTH * 2
const VIEWPORT_HEIGHT = FILM_HEIGHT * 2
/** Elements a picture of the page can't use, or would show where the page didn't. */
const DROPPED = 'script, noscript, iframe, link:not([rel~="stylesheet"])'

export interface Snapshots {
  /** Stop copying, and draw the copies taken since the start; `paintedAt` is the first paint on this page's clock. */
  end(paintedAt: number | null): Promise<Shot[]>
  /** Stop copying and draw nothing. */
  stop(): void
}

/**
 * The copies the screen showed: none before the first paint, and the last one
 * before it moved to the first paint. Without a paint time, all of them.
 */
export function paintedOnly<T extends { at: number }>(copies: T[], paintedAt: number | null): T[] {
  if (paintedAt === null) return copies
  const before = copies.filter((copy) => copy.at < paintedAt)
  const after = copies.filter((copy) => copy.at >= paintedAt)
  const first = before.at(-1)
  return first && after[0]?.at !== paintedAt ? [{ ...first, at: paintedAt }, ...after] : after
}

/** Copies the checkout's DOM in `frame` on every animation frame in which it changed. `onWork` is told how long each copy took. */
export function startSnapshots(frame: HTMLIFrameElement, onWork: (ms: number) => void = () => {}): Snapshots {
  const copies: Array<{ at: number; root: Element }> = []
  let doc: Document | null = null
  let observer: MutationObserver | null = null
  let changed = false
  let stopped = false

  const tick = (now: number) => {
    if (stopped) return
    const started = performance.now()
    let current: Document | null = null
    try {
      current = frame.contentDocument
    } catch {
      // Another origin: nothing to copy.
    }
    // The blank page the lab loads first isn't the checkout.
    if (current && current !== doc && current.URL !== 'about:blank') {
      observer?.disconnect()
      doc = current
      observer = new MutationObserver(() => (changed = true))
      observer.observe(current, { subtree: true, childList: true, attributes: true, characterData: true })
      changed = true
    }
    if (changed && doc?.documentElement) {
      changed = false
      copies.push({ at: now, root: doc.documentElement.cloneNode(true) as Element })
      onWork(performance.now() - started)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  const stop = () => {
    stopped = true
    observer?.disconnect()
  }

  return {
    stop,
    async end(paintedAt) {
      stop()
      const css = new Map<string, Promise<string>>()
      const cssOf = (href: string) => {
        if (!css.has(href)) css.set(href, fetch(href, { cache: 'force-cache' }).then((r) => (r.ok ? r.text() : ''), () => ''))
        return css.get(href)!
      }
      const shots: Shot[] = []
      let last = ''
      for (const copy of paintedOnly(copies, paintedAt)) {
        const markup = await pageMarkup(copy.root, cssOf)
        // A change the picture can't show (an attribute on a script, say) makes no new frame.
        if (markup === last) continue
        last = markup
        const src = await draw(markup)
        if (src) shots.push({ at: copy.at, src })
      }
      return shots
    },
  }
}

/** The copy as XHTML: no scripts, its stylesheets inlined, at the lab's viewport size. */
async function pageMarkup(root: Element, cssOf: (href: string) => Promise<string>): Promise<string> {
  const page = root.cloneNode(true) as HTMLElement
  for (const link of [...page.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')]) {
    const style = page.ownerDocument.createElement('style')
    style.textContent = link.href ? await cssOf(link.href) : ''
    link.replaceWith(style)
  }
  page.querySelectorAll(DROPPED).forEach((element) => element.remove())
  page.style.width = `${VIEWPORT_WIDTH}px`
  page.style.height = `${VIEWPORT_HEIGHT}px`
  page.style.overflow = 'hidden'
  return new XMLSerializer().serializeToString(page)
}

/** The page drawn as a 206 × 458 JPEG, or as the SVG itself where the browser won't let a canvas read it back. */
async function draw(markup: string): Promise<string | null> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${VIEWPORT_WIDTH}" height="${VIEWPORT_HEIGHT}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  const image = new Image(VIEWPORT_WIDTH, VIEWPORT_HEIGHT)
  image.src = url
  try {
    await image.decode()
  } catch {
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.width = FILM_WIDTH
  canvas.height = FILM_HEIGHT
  const context = canvas.getContext('2d')!
  // A JPEG has no transparency: what the page leaves transparent is the browser's white.
  context.fillStyle = 'white'
  context.fillRect(0, 0, FILM_WIDTH, FILM_HEIGHT)
  context.drawImage(image, 0, 0, FILM_WIDTH, FILM_HEIGHT)
  try {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7))
    return blob ? URL.createObjectURL(blob) : url
  } catch {
    // Safari taints a canvas that draws a <foreignObject>: the SVG shows the page as well.
    return url
  }
}
