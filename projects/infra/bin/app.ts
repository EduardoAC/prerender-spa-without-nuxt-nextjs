// `pnpm exec cdk synth` needs no AWS credentials: the stack is environment-agnostic.
import cdk from 'aws-cdk-lib'
import { resolve } from 'node:path'
import { StaticCheckoutStack } from '../src/static-checkout-stack.ts'

const app = new cdk.App()
const distRoot = resolve(String(app.node.tryGetContext('distRoot') ?? '..'))
new StaticCheckoutStack(app, 'PrerenderPayCheckoutStatic', {
  distRoot,
  description: 'Prerender Pay demo checkout: SPA and SSG variants on S3 + CloudFront, resolved by a CloudFront Function (prerender-spa-without-nuxt-nextjs).',
})
