export default defineEventHandler((event) => fixture(`i18n/${getRouterParam(event, 'file')}`))
