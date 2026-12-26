import { green } from "@/theme/colors/green";
import { red } from "@/theme/colors/red";
import { neutral } from "@/theme/colors/neutral";
import { indigo } from "@/theme/colors/indigo";
import { animationStyles } from "@/theme/animation-styles";
import { zIndex } from "@/theme/tokens/z-index";
import { shadows } from "@/theme/tokens/shadows";
import { durations } from "@/theme/tokens/durations";
import { colors } from "@/theme/tokens/colors";
import { textStyles } from "@/theme/text-styles";
import { layerStyles } from "@/theme/layer-styles";
import { keyframes } from "@/theme/keyframes";
import { globalCss } from "@/theme/global-css";
import { conditions } from "@/theme/conditions";
import { slotRecipes, recipes } from "@/theme/recipes";
import { defineConfig } from '@pandacss/dev'
export default defineConfig({
  preflight: true,
  include: ['./src/**/*.{ts,tsx}'],
  exclude: [],
  jsxFramework: 'react',
  outdir: 'styled-system',
  hooks: {
    // Panda 1.12.3 bug: generating jsx/is-valid-prop.mjs without memoisation,
    // it strips `memo(` but keeps its `/* @__PURE__ */`, which then sits in
    // front of a bare arrow function. Rolldown warns (INVALID_ANNOTATION) on
    // every build. The comment does nothing there, so drop it from the
    // generated code instead of turning the check off for our own code too.
    'codegen:prepare': ({ artifacts }) => {
      for (const artifact of artifacts) {
        for (const file of artifact.files) {
          if (file.code) file.code = file.code.replace('= /* @__PURE__ */ ((prop) =>', '= ((prop) =>')
        }
      }
      return artifacts
    },
  },
  // The showcase isn't measured, so it lists the recipes it uses, with every
  // variant: some are chosen at runtime (badge colours, button states).
  staticCss: {
    recipes: {
      alert: ['*'], badge: ['*'], button: ['*'], card: ['*'], heading: ['*'], segmentGroup: ['*'],
      spinner: ['*'], table: ['*'], tabs: ['*'], text: ['*'],
    },
  },
  globalCss: globalCss,
  conditions: conditions,

  theme: {
    extend: {
      animationStyles: animationStyles,
      recipes: recipes,
      slotRecipes: slotRecipes,
      keyframes: keyframes,
      layerStyles: layerStyles,
      textStyles: textStyles,

      tokens: {
        colors: colors,
        durations: durations,
        // The showcase's own sizes, outside src/theme (an exact copy of the
        // checkouts' theme, kept so by check-sync).
        sizes: {
          // The viewport every checkout iframe gets: phone-wide, and tall enough for
          // the longest page (PL deposit, three payment methods). VariantFrame scales
          // the iframe down to fit its slot, so the whole checkout is always in view.
          checkout: {
            width: { value: '25rem' },
            height: { value: '46rem' },
          },
          // A slot in the Side by side race. Both rows (Vue over React) have to fit
          // in the window, because Chrome doesn't paint off-screen cross-origin
          // frames: half the window less each row's card chrome (about 9.5rem, which
          // VariantFrame keeps fixed) and half the gap between the rows.
          raceFrame: { value: 'clamp(8rem, calc(50dvh - 10.25rem), 46rem)' },
          // A slot in the Presentation tab: the window less the card's chrome, so
          // the whole card, numbers and checkout, is on screen at once.
          presentFrame: { value: 'clamp(16rem, calc(100dvh - 15rem), 46rem)' },
        },
        zIndex: zIndex
      },

      semanticTokens: {
        colors: {
          fg: {
            default: {
              value: {
                _light: "{colors.gray.12}",
                _dark: "{colors.gray.12}"
              }
            },

            muted: {
              value: {
                _light: "{colors.gray.11}",
                _dark: "{colors.gray.11}"
              }
            },

            subtle: {
              value: {
                _light: "{colors.gray.10}",
                _dark: "{colors.gray.10}"
              }
            }
          },

          border: {
            value: {
              _light: "{colors.gray.4}",
              _dark: "{colors.gray.4}"
            }
          },

          error: {
            value: {
              _light: "{colors.red.9}",
              _dark: "{colors.red.9}"
            }
          },

          indigo: indigo,
          gray: neutral,
          canvas: { value: { _light: '{colors.gray.1}', _dark: '{colors.gray.1}' } },
          red: red,
          green: green
        },

        shadows: shadows,

        // Added by hand: the border radius scale the CLI's `init` adds ("sm",
        // the default), and the `canvas` token global-css.ts uses. Same values
        // as the upstream @park-ui/preset.
        radii: {
          l1: { value: '{radii.xs}' },
          l2: { value: '{radii.sm}' },
          l3: { value: '{radii.md}' },
        },
      }
    }
  }
})