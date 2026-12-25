/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `pages` in the GitHub Pages build (scripts/build-pages.ts at the repo root): no edge server, static variants only. */
  readonly VITE_STATIC_SITE?: string
}
