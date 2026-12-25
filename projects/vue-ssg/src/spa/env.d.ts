/// <reference types="vite/client" />

/** Set per build in vite.config.ts: which variant and entry this bundle is. */
declare const __PRERENDER_PAY_VARIANT__: string
declare const __PRERENDER_PAY_ENTRY__: 'spa' | 'ssg' | 'ssr'
/** `version` from package.json. */
declare const __APP_VERSION__: string

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}
