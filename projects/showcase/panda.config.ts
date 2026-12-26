import { green } from "@/theme/colors/green";
import { red } from "@/theme/colors/red";
import { neutral } from "@/theme/colors/neutral";
import { indigo } from "@/theme/colors/indigo";
import { amber } from "./src/tokens/amber";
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
    // The timeline bars place their segments and markers on grid lines chosen
    // at runtime (src/lib/timeline.ts: 200 columns), so every line is generated.
    css: [{ properties: { gridColumnStart: Array.from({ length: 201 }, (_, i) => String(i + 1)), gridColumnEnd: Array.from({ length: 201 }, (_, i) => String(i + 1)) } }],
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
          // The height of a checkout frame in the Side by side race: tall enough for
          // the whole checkout at that breakpoint's column width, so nothing is cut
          // off or scaled. The longest page (PL deposit, three payment methods, or
          // the longest translations) measured 976 px at 200 px wide (md, three
          // columns), about 810 px at 290 px (lg) and 760 px at 375 px and wider.
          raceFrame: {
            base: { value: '52rem' },
            md: { value: '62rem' },
            lg: { value: '52rem' },
            xl: { value: '48rem' },
          },
          // The in-browser lab's phone: the local lab's 412 × 915 viewport, drawn at half
          // size, as the filmstrips are (206 × 458), so the recording crops to that size.
          labPhone: {
            width: { value: '25.75rem' },
            height: { value: '57.1875rem' },
            shownWidth: { value: '12.875rem' },
            shownHeight: { value: '28.59375rem' },
          },
        },
        // A filmstrip frame's shape: the lab's 412 × 915 phone viewport.
        aspectRatios: {
          phone: { value: '412 / 915' },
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
          green: green,
          amber: amber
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