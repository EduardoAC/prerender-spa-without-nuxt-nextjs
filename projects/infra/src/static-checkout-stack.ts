// S3 + CloudFront for the four static variants (vue-spa, vue-ssg, react-spa,
// react-ssg) and the mock API as JSON files. The SSR variants (Nuxt, Next.js)
// need a server per request, so they're out of scope for this stack.
//
//   viewer → CloudFront Function (viewer request: market × locale × journey →
//            prerendered file, SPA fallback, API → JSON file) → cache → S3
//
// Cache policy, per kind of file:
//   - hashed assets (*/assets/*): immutable, one year, no function
//   - HTML and build reports: a short TTL, so a release shows up fast; the
//     versioned entry (index-v1.2.0.html) never changes, the alias does
//   - /api/*: not cached (session data); /i18n/*: a few minutes
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import cdk from 'aws-cdk-lib'
import cloudfront from 'aws-cdk-lib/aws-cloudfront'
import origins from 'aws-cdk-lib/aws-cloudfront-origins'
import s3 from 'aws-cdk-lib/aws-s3'
import deploy from 'aws-cdk-lib/aws-s3-deployment'
import type { Construct } from 'constructs'

const here = fileURLToPath(new URL('.', import.meta.url))
export const EDGE_FUNCTION_FILE = join(here, 'edge', 'cloudfront-function.js')
const FIXTURES = join(here, '..', 'fixtures')

export const STATIC_VARIANTS = ['vue-spa', 'vue-ssg', 'react-spa', 'react-ssg'] as const

/** Vite's hashed output: dist/assets/ for the SPA entry, dist/ssg/assets/ for the prerender entry. */
export const ASSET_GLOBS = ['assets/*', 'ssg/assets/*']
const HTML_CACHE_CONTROL = 'public, max-age=60, must-revalidate'
const ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable'

interface Markets {
  markets: Record<string, { locales: string[] }>
  journeys: string[]
}

export interface StaticCheckoutStackProps extends cdk.StackProps {
  /** The folder that holds each project's folder (`{distRoot}/{variant}/dist`). */
  distRoot: string
}

/** The stable aliases to invalidate after a deploy. Versioned files and hashed assets never change, so they're not. */
export function invalidationPaths(variant: string, markets: Markets): string[] {
  const paths = [`/${variant}/index.html`, `/${variant}/build-report.json`]
  if (variant.endsWith('-ssg')) {
    for (const [market, config] of Object.entries(markets.markets)) {
      for (const locale of config.locales) for (const journey of markets.journeys) paths.push(`/${variant}/ssg/${market}/${locale}/${journey}/index.html`)
    }
  }
  return paths
}

export class StaticCheckoutStack extends cdk.Stack {
  readonly bucket: s3.Bucket
  readonly distribution: cloudfront.Distribution

  constructor(scope: Construct, id: string, props: StaticCheckoutStackProps) {
    super(scope, id, props)
    const markets = JSON.parse(readFileSync(join(FIXTURES, 'markets.json'), 'utf8')) as Markets

    this.bucket = new s3.Bucket(this, 'Site', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // A demo: tearing the stack down removes the files too.
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    })

    // The same file the local edge server runs (a synced copy of contract/edge/cloudfront-function.js).
    const resolver = new cloudfront.Function(this, 'EdgeResolver', {
      code: cloudfront.FunctionCode.fromFile({ filePath: EDGE_FUNCTION_FILE }),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      comment: 'Resolves market x locale x journey to the prerendered file; the SPA is the fallback',
    })
    const viewerRequest = [{ function: resolver, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }]

    // The function rewrites the URI before the cache lookup, so the rewritten
    // path is the cache key: no host, query or cookies needed in it.
    const html = new cloudfront.CachePolicy(this, 'HtmlPolicy', {
      comment: 'HTML and build reports: short TTL',
      defaultTtl: cdk.Duration.seconds(60),
      maxTtl: cdk.Duration.minutes(5),
      minTtl: cdk.Duration.seconds(0),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.none(),
      headerBehavior: cloudfront.CacheHeaderBehavior.none(),
      cookieBehavior: cloudfront.CacheCookieBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    })
    const i18n = new cloudfront.CachePolicy(this, 'TranslationsPolicy', {
      comment: 'Translations: a few minutes',
      defaultTtl: cdk.Duration.minutes(5),
      maxTtl: cdk.Duration.hours(1),
      minTtl: cdk.Duration.seconds(0),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    })

    const origin = origins.S3BucketOrigin.withOriginAccessControl(this.bucket)
    this.distribution = new cloudfront.Distribution(this, 'Cdn', {
      comment: 'Acme Pay demo checkout (static variants)',
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: html,
        functionAssociations: viewerRequest,
        compress: true,
      },
      additionalBehaviors: {
        '*/assets/*': {
          origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          compress: true,
        },
        '/api/*': {
          origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          functionAssociations: viewerRequest,
        },
        '/i18n/*': {
          origin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: i18n,
          compress: true,
        },
      },
    })

    // Every variant: hashed assets first (immutable), then the HTML that
    // references them (short TTL), with a scoped invalidation of the aliases.
    // `prune: false` keeps earlier versions, so pages still open on them keep working.
    for (const variant of STATIC_VARIANTS) {
      const dist = join(props.distRoot, variant, 'dist')
      if (!existsSync(join(dist, 'build-report.json'))) {
        cdk.Annotations.of(this).addWarning(`${variant} isn't built (${dist}); it won't be deployed. Run pnpm run build at the repo root first.`)
        continue
      }
      // One asset (the whole dist/), split by `aws s3 sync` filters: excludes, then includes.
      const source = deploy.Source.asset(dist)
      const assets = new deploy.BucketDeployment(this, `${variant}-assets`, {
        destinationBucket: this.bucket,
        destinationKeyPrefix: `${variant}/`,
        sources: [source],
        exclude: ['*'],
        include: ASSET_GLOBS,
        cacheControl: [deploy.CacheControl.fromString(ASSET_CACHE_CONTROL)],
        prune: false,
      })
      const pages = new deploy.BucketDeployment(this, `${variant}-html`, {
        destinationBucket: this.bucket,
        destinationKeyPrefix: `${variant}/`,
        sources: [source],
        exclude: ASSET_GLOBS,
        cacheControl: [deploy.CacheControl.fromString(HTML_CACHE_CONTROL)],
        prune: false,
        distribution: this.distribution,
        distributionPaths: invalidationPaths(variant, markets),
      })
      pages.node.addDependency(assets)
    }

    // The mock API as JSON files, at the keys the edge function rewrites to.
    const api: Record<string, string> = {}
    for (const market of Object.keys(markets.markets)) {
      api[`api/${market}/player.json`] = readFileSync(join(FIXTURES, 'player', `${market}.json`), 'utf8')
      for (const journey of markets.journeys) api[`api/${market}/eligibility/${journey}.json`] = readFileSync(join(FIXTURES, 'eligibility', `${market}-${journey}.json`), 'utf8')
    }
    for (const locale of Object.values(markets.markets).flatMap((config) => config.locales)) api[`i18n/${locale}.json`] = readFileSync(join(FIXTURES, 'i18n', `${locale}.json`), 'utf8')
    new deploy.BucketDeployment(this, 'mock-api', {
      destinationBucket: this.bucket,
      sources: Object.entries(api).map(([key, body]) => deploy.Source.data(key, body)),
      contentType: 'application/json; charset=utf-8',
      cacheControl: [deploy.CacheControl.fromString('no-store')],
      prune: false,
    })

    new cdk.CfnOutput(this, 'CheckoutUrl', {
      description: 'The demo-only ?market= fallback picks the market on the CloudFront default domain',
      value: `https://${this.distribution.distributionDomainName}/vue-ssg/index-v1.2.0.html?market=pl&locale=pl-PL&page=deposit`,
    })
    new cdk.CfnOutput(this, 'BucketName', { value: this.bucket.bucketName })
  }
}
