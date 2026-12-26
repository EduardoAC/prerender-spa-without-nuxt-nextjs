# GitHub repository settings

These settings live on GitHub, not in the code. Apply them once after the first push.

- **Description:** Prerender (SSG) an existing Vue or React SPA without Nuxt or Next.js, measured side by side against SPA and SSR, with CloudFront Functions edge resolution.
- **Website:** https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs
- **Pages:** Settings → Pages → Source: **GitHub Actions**, so [`pages.yml`](../.github/workflows/pages.yml) can deploy the static demo from `main`.
- **Topics:** `static-site-generation`, `ssg`, `prerendering`, `spa`, `ssr`, `vue`, `vue3`, `vite-ssg`, `react`, `vite`, `nuxt`, `nextjs`, `web-performance`, `core-web-vitals`, `lcp`, `cloudfront-functions`, `aws-cloudfront`, `edge-computing`, `park-ui`, `ark-ui`. These match the root `package.json` `keywords`.

With the GitHub CLI:

```bash
gh repo edit EduardoAC/prerender-spa-without-nuxt-nextjs \
  --description "Prerender (SSG) an existing Vue or React SPA without Nuxt or Next.js, measured side by side against SPA and SSR, with CloudFront Functions edge resolution." \
  --homepage "https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs" \
  --add-topic static-site-generation,ssg,prerendering,spa,ssr,vue,vue3,vite-ssg,react,vite,nuxt,nextjs,web-performance,core-web-vitals,lcp,cloudfront-functions,aws-cloudfront,edge-computing,park-ui,ark-ui
```

Three links in `contract/links.json` are `"pending": true` until their pages exist: `project.page` (the write-up), `project.demo` (the GitHub Pages site, after its first deploy) and `talk.page`. When one goes live, remove its `"pending": true`, then run `node scripts/check-sync.ts --fix && node scripts/readme-links.ts`, so every README links it directly.
