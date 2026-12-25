export default defineEventHandler((event) => fixture(`player/${getRouterParam(event, 'market')}.json`))
