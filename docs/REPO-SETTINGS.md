# GitHub repository settings

These settings live on GitHub, not in the code. Apply them once after the first push.

- **Description:** Prerender (SSG) an existing Vue or React SPA without Nuxt or Next.js, measured side by side against SPA and SSR, with CloudFront Functions edge resolution.
- **Website:** https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs
- **Topics:** `static-site-generation`, `ssg`, `prerendering`, `spa`, `ssr`, `vue`, `vue3`, `vite-ssg`, `react`, `vite`, `nuxt`, `nextjs`, `web-performance`, `core-web-vitals`, `lcp`, `cloudfront-functions`, `aws-cloudfront`, `edge-computing`, `park-ui`, `ark-ui`. These match the root `package.json` `keywords`.

With the GitHub CLI:

```bash
gh repo edit EduardoAC/prerender-spa-without-nuxt-nextjs \
  --description "Prerender (SSG) an existing Vue or React SPA without Nuxt or Next.js, measured side by side against SPA and SSR, with CloudFront Functions edge resolution." \
  --homepage "https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs" \
  --add-topic static-site-generation,ssg,prerendering,spa,ssr,vue,vue3,vite-ssg,react,vite,nuxt,nextjs,web-performance,core-web-vitals,lcp,cloudfront-functions,aws-cloudfront,edge-computing,park-ui,ark-ui
```

After `project.page` and `project.repo` go live, remove `"pending": true` from them in `contract/links.json`, then run `node scripts/check-sync.mjs --fix && node scripts/readme-links.mjs` so every README links them directly.
