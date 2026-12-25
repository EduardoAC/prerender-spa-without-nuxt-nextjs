// Synthesises the stack in memory and asserts on the CloudFormation template.
// No AWS credentials and no real builds: each variant gets a tiny fake dist/.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import cdk from 'aws-cdk-lib'
import assertions from 'aws-cdk-lib/assertions'
import { beforeAll, describe, expect, test } from 'vitest'
import { EDGE_FUNCTION_FILE, invalidationPaths, STATIC_VARIANTS, StaticCheckoutStack } from '../src/static-checkout-stack.ts'

const { Template, Match, Annotations } = assertions
const markets = JSON.parse(readFileSync(new URL('../fixtures/markets.json', import.meta.url), 'utf8'))

function fakeDistRoot(variants: readonly string[]) {
  const root = mkdtempSync(join(tmpdir(), 'prerender-pay-infra-'))
  for (const variant of variants) {
    mkdirSync(join(root, variant, 'dist', 'assets'), { recursive: true })
    writeFileSync(join(root, variant, 'dist', 'index-v1.2.0.html'), '<!doctype html>')
    writeFileSync(join(root, variant, 'dist', 'build-report.json'), '{}')
    writeFileSync(join(root, variant, 'dist', 'assets', 'index-abc.js'), '')
  }
  return root
}

let template: assertions.Template
let stack: StaticCheckoutStack
beforeAll(() => {
  const app = new cdk.App()
  stack = new StaticCheckoutStack(app, 'Test', { distRoot: fakeDistRoot(STATIC_VARIANTS) })
  template = Template.fromStack(stack)
})

describe('bucket', () => {
  test('private, encrypted, TLS only', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
      BucketEncryption: { ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] },
    })
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } })]) },
    })
  })
})

describe('the CloudFront Function', () => {
  test('is the synced edge function, byte for byte, on cloudfront-js-2.0', () => {
    template.hasResourceProperties('AWS::CloudFront::Function', {
      FunctionCode: readFileSync(EDGE_FUNCTION_FILE, 'utf8'),
      FunctionConfig: Match.objectLike({ Runtime: 'cloudfront-js-2.0' }),
    })
  })

  test('runs on viewer request for HTML and the API, not for hashed assets', () => {
    const config = Object.values(template.findResources('AWS::CloudFront::Distribution'))[0]!.Properties.DistributionConfig
    expect(config.DefaultCacheBehavior.FunctionAssociations[0].EventType).toBe('viewer-request')
    const behaviors = Object.fromEntries(config.CacheBehaviors.map((b: { PathPattern: string }) => [b.PathPattern, b]))
    expect(behaviors['*/assets/*'].FunctionAssociations).toBeUndefined()
    expect(behaviors['/api/*'].FunctionAssociations[0].EventType).toBe('viewer-request')
  })
})

describe('cache policies', () => {
  test('HTML: a short TTL, and nothing but the rewritten path in the cache key', () => {
    template.hasResourceProperties('AWS::CloudFront::CachePolicy', {
      CachePolicyConfig: Match.objectLike({
        DefaultTTL: 60,
        MaxTTL: 300,
        ParametersInCacheKeyAndForwardedToOrigin: Match.objectLike({ QueryStringsConfig: { QueryStringBehavior: 'none' }, CookiesConfig: { CookieBehavior: 'none' } }),
      }),
    })
  })

  test('hashed assets use the managed CachingOptimized policy; the API is not cached', () => {
    const config = Object.values(template.findResources('AWS::CloudFront::Distribution'))[0]!.Properties.DistributionConfig
    const policy = (pattern: string) => config.CacheBehaviors.find((b: { PathPattern: string }) => b.PathPattern === pattern).CachePolicyId
    expect(policy('*/assets/*')).toBe('658327ea-f89d-4fab-a63d-7e88639e58f6') // CachingOptimized
    expect(policy('/api/*')).toBe('4135ea2d-6df8-44a3-9df3-4b5a84be39ad') // CachingDisabled
  })
})

describe('deployments', () => {
  test('two per static variant: immutable assets, then short-TTL HTML that waits for them', () => {
    const deployments = template.findResources('Custom::CDKBucketDeployment')
    expect(Object.keys(deployments)).toHaveLength(STATIC_VARIANTS.length * 2 + 1)
    for (const variant of STATIC_VARIANTS) {
      template.hasResourceProperties('Custom::CDKBucketDeployment', {
        DestinationBucketKeyPrefix: `${variant}/`,
        Prune: false,
        SystemMetadata: { 'cache-control': 'public, max-age=31536000, immutable' },
        Include: ['assets/*', 'ssg/assets/*'],
      })
      template.hasResourceProperties('Custom::CDKBucketDeployment', {
        DestinationBucketKeyPrefix: `${variant}/`,
        SystemMetadata: { 'cache-control': 'public, max-age=60, must-revalidate' },
        Exclude: ['assets/*', 'ssg/assets/*'],
        DistributionPaths: invalidationPaths(variant, markets),
      })
    }
  })

  test('invalidation is scoped to the stable aliases: never /*', () => {
    expect(invalidationPaths('vue-spa', markets)).toEqual(['/vue-spa/index.html', '/vue-spa/build-report.json'])
    const ssg = invalidationPaths('react-ssg', markets)
    expect(ssg).toHaveLength(2 + 26)
    expect(ssg).toContain('/react-ssg/ssg/gr/en-GR/withdrawal/index.html')
    expect(ssg.some((path) => path.includes('*'))).toBe(false)
  })

  test('the mock API is deployed as JSON, at the keys the edge function rewrites to', () => {
    template.hasResourceProperties('Custom::CDKBucketDeployment', {
      SystemMetadata: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  })

  test('the SSR variants are not part of this stack', () => {
    expect(JSON.stringify(template.toJSON())).not.toMatch(/vue-ssr|react-ssr/)
  })
})

describe('without builds', () => {
  test('synthesises anyway and warns for each variant that is not built', () => {
    const app = new cdk.App()
    const empty = new StaticCheckoutStack(app, 'Empty', { distRoot: fakeDistRoot([]) })
    Annotations.fromStack(empty).hasWarning('*', Match.stringLikeRegexp("vue-ssg isn't built"))
    expect(Object.keys(Template.fromStack(empty).findResources('Custom::CDKBucketDeployment'))).toHaveLength(1)
  })
})
