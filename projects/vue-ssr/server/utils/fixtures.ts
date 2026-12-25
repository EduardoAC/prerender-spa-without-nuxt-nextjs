// The mock API for standalone runs, from the bundled fixtures. Behind the edge
// server the API is the edge's (same routes, same files).
export async function fixture(path: string) {
  const data = await useStorage('assets:fixtures').getItem(path)
  if (data == null) throw createError({ statusCode: 404, statusMessage: `No fixture ${path}` })
  return data
}
