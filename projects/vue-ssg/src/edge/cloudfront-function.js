// CloudFront Function (viewer request, runtime cloudfront-js-2.0).
//
// Resolves a checkout request to its prerendered file at the edge, without an
// origin round trip and without changing the browser URL:
//
//   https://cashier.acme-pay.pl/index-v1.2.0.html?locale=pl-PL&page=deposit
//   → /ssg/pl/pl-PL/deposit/index-v1.2.0.html
//
//   http://pl.localhost:8080/vue-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit
//   → /vue-ssg/ssg/pl/pl-PL/deposit/index-v1.2.0.html
//
// 1. Market from the host (regular expression): cashier.<brand>.{tld} with a
//    TLD → market map in production, {market}.localhost locally, and `?market=`
//    as a demo-only fallback for CloudFront default domains.
// 2. Locale from `locale`; it must belong to the market.
// 3. Page from `page`: deposit or withdrawal.
// 4. Rewrite the URI. Anything unknown is left untouched and falls through to
//    the SPA entry: the SPA is always the fallback. The query string is kept,
//    because the app still reads it.
//
// It also maps the mock API onto static JSON files for the S3 deploy
// (projects/infra), because S3 can't key an object by its query string:
//   /api/pl/player                        → /api/pl/player.json
//   /api/pl/eligibility?journey=deposit   → /api/pl/eligibility/deposit.json
// (The local edge server answers the API itself, before this function runs.)
//
// This is a CloudFront Function, not Lambda@Edge: no imports, no network, a
// few hundred microseconds at every edge location. The same file runs in the
// local edge server (projects/edge) and in AWS (projects/infra).
//
// Canonical copy: contract/edge/cloudfront-function.js (kept in sync by
// scripts/check-sync.ts).

// BEGIN ALLOW-LIST (generated from markets.json by scripts/generate-edge-allowlist.ts)
var MARKET_LOCALES = { br: ['pt-BR', 'en-GB', 'es-ES'], pl: ['pl-PL', 'en-GB', 'es-ES'], ro: ['ro-RO', 'en-GB', 'es-ES'], gr: ['el-GR', 'en-GR', 'en-GB', 'es-ES'] };
var TLD_TO_MARKET = { pl: 'pl', ro: 'ro', gr: 'gr', 'com.br': 'br' };
var PRODUCTION_HOST = /^cashier\.[a-z0-9-]+\.(pl|ro|gr|com\.br)$/;
var LOCAL_HOST = /^(br|pl|ro|gr)\.localhost$/;
var JOURNEYS = ['deposit', 'withdrawal'];
// END ALLOW-LIST

// Path prefixes that hold an SSG build. Requests under any other prefix are
// never rewritten. At the root, only versioned files are rewritten (production
// shape); the root alias stays untouched.
var SSG_PREFIXES = ['vue-ssg', 'react-ssg'];

// /{prefix}/index-v1.2.0.html, /{prefix}/index.html, /{prefix}/, /index-v1.2.0.html
var ENTRY_URI = /^\/(?:([a-z0-9-]+)\/)?(?:index(?:-v(\d+\.\d+\.\d+))?\.html)?$/;

// /api/{market}/player, /api/{market}/eligibility
var API_URI = /^\/api\/([a-z]+)\/(player|eligibility)$/;

function handler(event) {
  var request = event.request;
  var target = resolveApi(request) || resolve(request);
  if (target) {
    request.uri = target;
  }
  return request;
}

function resolve(request) {
  var match = ENTRY_URI.exec(String(request.uri || '').toLowerCase());
  if (!match) return null;
  var prefix = match[1] || '';
  var version = match[2] || null;
  if (prefix && SSG_PREFIXES.indexOf(prefix) === -1) return null;
  if (!prefix && !version) return null;

  var query = request.querystring || {};
  // The host's per-market flag can ask for the SPA entry explicitly.
  if (lower(param(query, 'entry')) === 'spa') return null;

  var market = marketFromHost(hostOf(request)) || lower(param(query, 'market'));
  if (!market || !MARKET_LOCALES.hasOwnProperty(market)) return null;

  var locale = canonicalLocale(param(query, 'locale'));
  if (MARKET_LOCALES[market].indexOf(locale) === -1) return null;

  var page = lower(param(query, 'page'));
  if (JOURNEYS.indexOf(page) === -1) return null;

  var file = version ? 'index-v' + version + '.html' : 'index.html';
  return (prefix ? '/' + prefix : '') + '/ssg/' + market + '/' + locale + '/' + page + '/' + file;
}

function resolveApi(request) {
  var match = API_URI.exec(String(request.uri || ''));
  if (!match || !MARKET_LOCALES.hasOwnProperty(match[1])) return null;
  if (match[2] === 'player') return '/api/' + match[1] + '/player.json';
  var journey = lower(param(request.querystring || {}, 'journey')) || 'deposit';
  return JOURNEYS.indexOf(journey) === -1 ? null : '/api/' + match[1] + '/eligibility/' + journey + '.json';
}

function hostOf(request) {
  var header = request.headers && request.headers.host;
  return header && header.value ? header.value.toLowerCase().replace(/:\d+$/, '') : '';
}

function marketFromHost(host) {
  var production = PRODUCTION_HOST.exec(host);
  if (production) return TLD_TO_MARKET[production[1]] || null;
  var local = LOCAL_HOST.exec(host);
  return local ? local[1] : null;
}

// Query keys are matched case-insensitively.
function param(query, name) {
  var keys = Object.keys(query);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === name && query[keys[i]]) return String(query[keys[i]].value || '');
  }
  return '';
}

function lower(value) {
  return String(value || '').trim().toLowerCase();
}

// pl-pl, PL_pl → pl-PL
function canonicalLocale(value) {
  var parts = String(value || '').trim().split(/[-_]/);
  if (!parts[0]) return '';
  return parts[1] ? parts[0].toLowerCase() + '-' + parts[1].toUpperCase() : parts[0].toLowerCase();
}
