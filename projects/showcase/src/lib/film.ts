// Filming for the in-browser lab: the local lab films each load with the Chrome
// DevTools Protocol's screencast, which a page can't use. A page can record its
// own tab, with the visitor's permission, and crop the recording to one element
// (Region Capture, Chrome and Edge). Each new frame of the cropped recording is
// drawn at the local lab's size (206 × 458) and kept as a JPEG, with the time it
// was captured, so the same filmstrips can be drawn from it.

/** The frames' size: half the 412 × 915 viewport, as the local lab's screencast. */
export const FILM_WIDTH = 206
export const FILM_HEIGHT = 458
/** How long to wait for the recording's first frame. */
const START_TIMEOUT_MS = 3000

export interface Shot {
  /** When it was captured, on this page's performance clock (ms). */
  at: number
  src: string
}

export interface Film {
  /** Start keeping frames; `onWork` is told how long each one took to keep, on the main thread. */
  begin(onWork?: (ms: number) => void): void
  /** Stop keeping frames, and hand over the ones kept since begin(). */
  end(): Promise<Shot[]>
  /** Stop recording the tab. */
  stop(): void
}

// Region Capture and the capture options for the current tab, not in TypeScript's DOM types yet.
interface CroppableTrack extends MediaStreamTrack {
  cropTo(target: unknown): Promise<void>
}
interface CropTargetStatic {
  fromElement(element: Element): Promise<unknown>
}

/** Why this browser can't film, or null when it can. */
export function filmingUnsupported(win: Window = window): string | null {
  if (!win.navigator.mediaDevices?.getDisplayMedia) return "This browser can't record a tab."
  if (!('CropTarget' in win)) return "This browser can't crop a recording to the checkout (Region Capture is in Chrome and Edge)."
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return "This browser can't read the recording frame by frame."
  return null
}

/** Times the shots from the checkout's navigation start, as the local lab does, dropping any from before it. */
export function frameTimes(shots: Shot[], navigationStart: number): Array<{ t: number; src: string }> {
  return shots
    .map((shot) => ({ t: Math.round(shot.at - navigationStart), src: shot.src }))
    .filter((frame) => frame.t >= 0)
    .sort((a, b) => a.t - b.t)
}

/**
 * Asks to record this tab, crops the recording to `target`, and plays it in
 * `video`, an element on the page (a frame callback needs one that's rendered).
 * Throws with a reason when the visitor says no or the browser can't.
 */
export async function startFilming(target: Element, video: HTMLVideoElement): Promise<Film> {
  const unsupported = filmingUnsupported()
  if (unsupported) throw new Error(unsupported)
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
  } as DisplayMediaStreamOptions)
  const track = stream.getVideoTracks()[0] as CroppableTrack | undefined
  try {
    if (!track) throw new Error('The recording has no video.')
    if (track.getSettings().displaySurface !== 'browser') throw new Error('Pick this tab to film the checkout, not a window or a screen.')
    const crop = await (window as unknown as { CropTarget: CropTargetStatic }).CropTarget.fromElement(target)
    // cropTo fails if the visitor picked another tab: only this tab's elements can be cropped to.
    await track.cropTo(crop).catch(() => {
      throw new Error('Pick this tab to film the checkout.')
    })
  } catch (failure) {
    stream.getTracks().forEach((t) => t.stop())
    throw failure
  }

  video.muted = true
  video.srcObject = stream
  // play() waits for the first frame. A browser that records nothing (headless, for one) never sends it.
  const started = await Promise.race([video.play().then(() => true), new Promise<false>((resolve) => setTimeout(() => resolve(false), START_TIMEOUT_MS))])
  if (!started) {
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    throw new Error("The tab's recording didn't start.")
  }

  const canvas = document.createElement('canvas')
  canvas.width = FILM_WIDTH
  canvas.height = FILM_HEIGHT
  const context = canvas.getContext('2d')!
  let keeping: ((ms: number) => void) | null = null
  let shots: Array<Promise<Shot | null>> = []
  let stopped = false

  const onFrame: VideoFrameRequestCallback = (now, metadata) => {
    if (stopped) return
    if (keeping) {
      const started = performance.now()
      context.drawImage(video, 0, 0, FILM_WIDTH, FILM_HEIGHT)
      // The frame's capture time when the browser gives one, else when it was presented.
      const at = metadata.captureTime ?? now
      shots.push(new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? { at, src: URL.createObjectURL(blob) } : null), 'image/jpeg', 0.6)))
      keeping(performance.now() - started)
    }
    video.requestVideoFrameCallback(onFrame)
  }
  video.requestVideoFrameCallback(onFrame)

  return {
    begin(onWork) {
      shots = []
      keeping = onWork ?? (() => {})
    },
    async end() {
      keeping = null
      return (await Promise.all(shots)).filter((shot): shot is Shot => shot !== null)
    },
    stop() {
      stopped = true
      keeping = null
      stream.getTracks().forEach((t) => t.stop())
      video.srcObject = null
    },
  }
}
