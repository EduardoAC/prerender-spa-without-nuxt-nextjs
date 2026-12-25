/** Set in next.config.ts (`compiler.define`): which variant and entry this bundle is. */
declare const __PRERENDER_PAY_VARIANT__: string
declare const __PRERENDER_PAY_ENTRY__: 'spa' | 'ssg' | 'ssr'
/** `version` from package.json. */
declare const __APP_VERSION__: string

// The shared logger reads Vite's `import.meta.env.DEV`; next.config.ts defines it.
interface ImportMetaEnv {
  readonly DEV: boolean
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
