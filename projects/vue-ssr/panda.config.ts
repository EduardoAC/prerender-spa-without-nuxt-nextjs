import { green } from "./src/theme/colors/green";
import { red } from "./src/theme/colors/red";
import { neutral } from "./src/theme/colors/neutral";
import { indigo } from "./src/theme/colors/indigo";
import { animationStyles } from "./src/theme/animation-styles";
import { zIndex } from "./src/theme/tokens/z-index";
import { shadows } from "./src/theme/tokens/shadows";
import { durations } from "./src/theme/tokens/durations";
import { colors } from "./src/theme/tokens/colors";
import { textStyles } from "./src/theme/text-styles";
import { layerStyles } from "./src/theme/layer-styles";
import { keyframes } from "./src/theme/keyframes";
import { globalCss } from "./src/theme/global-css";
import { conditions } from "./src/theme/conditions";
import { slotRecipes, recipes } from "./src/theme/recipes";
import { defineConfig } from '@pandacss/dev'

export default defineConfig({
  preflight: true,
  include: ['./src/**/*.{ts,vue}'],
  exclude: [],
  jsxFramework: 'vue',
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
  // Emit every variant of the Park UI recipes the checkout uses. Panda's
  // static extraction can't see variants applied through RootProvider or
  // computed at runtime, and every variant (Vue and React) must ship the same
  // CSS, so the list is explicit and identical in all six projects.
  staticCss: {
    recipes: {
      alert: ['*'], badge: ['*'], button: ['*'], card: ['*'], field: ['*'], heading: ['*'],
      input: ['*'], radioCardGroup: ['*'], skeleton: ['*'], spinner: ['*'], text: ['*'],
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