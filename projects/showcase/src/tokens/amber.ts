import { defineSemanticTokens } from '@pandacss/dev'

// The showcase's one palette of its own, for "needs improvement" in the Web
// Vitals ratings: Radix Colors' amber scale (MIT), in the same shape as the
// theme's palettes. It lives outside src/theme, which is a byte copy of the
// checkouts' theme (check-sync), and the checkouts never use it.
export const amber = defineSemanticTokens.colors({
  '1': { value: { _light: '#fefdfb', _dark: '#16120c' } },
  '2': { value: { _light: '#fefbe9', _dark: '#1d180f' } },
  '3': { value: { _light: '#fff7c2', _dark: '#302008' } },
  '4': { value: { _light: '#ffee9c', _dark: '#3f2700' } },
  '5': { value: { _light: '#fbe577', _dark: '#4d3000' } },
  '6': { value: { _light: '#f3d673', _dark: '#5c3d05' } },
  '7': { value: { _light: '#e9c162', _dark: '#714f19' } },
  '8': { value: { _light: '#e2a336', _dark: '#8f6424' } },
  '9': { value: { _light: '#ffc53d', _dark: '#ffc53d' } },
  '10': { value: { _light: '#ffba18', _dark: '#ffd60a' } },
  '11': { value: { _light: '#ab6400', _dark: '#ffca16' } },
  '12': { value: { _light: '#4f3422', _dark: '#ffe7b3' } },
})
