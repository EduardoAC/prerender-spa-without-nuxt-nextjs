export default defineEventHandler((event) => fixture(`eligibility/${getRouterParam(event, 'market')}-${getQuery(event).journey ?? 'deposit'}.json`))
