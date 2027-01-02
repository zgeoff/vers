import { definePreset } from '@pandacss/dev';
import presetBase from '@pandacss/preset-base';
import presetPanda from '@pandacss/preset-panda';

export const preset = definePreset({
  conditions: {
    invalid: '&:is([aria-invalid=true])',
  },
  globalCss: {
    body: {
      color: 'token(colors.text.primary)',
      fontFamily: 'token(fonts.sans)',
    },

    // the fixed game canvas sits at z-index -1, so this wash goes one below it
    'body::before': {
      backgroundImage:
        'radial-gradient(60% 60% at 15% 4%, rgba(45, 212, 191, 0.05), transparent 60%), radial-gradient(50% 50% at 92% 96%, rgba(167, 139, 250, 0.06), transparent 60%)',
      content: '""',
      inset: '0',
      pointerEvents: 'none',
      position: 'fixed',
      zIndex: '[-2]',
    },
    html: {
      '--global-color-border': 'colors.border.subtle',
      '--global-color-placeholder': 'colors.ink.500',
      '--global-font-body': 'fonts.sans',
      '--global-font-mono': 'fonts.mono',
      backgroundColor: 'token(colors.bg.canvas)',

      // the browser draws its own parts, such as a scroll bar, to match
      colorScheme: 'dark',
    },
  },
  name: 'vers-preset',
  presets: [
    presetBase,

    // pandacss's bundled default preset types five token groups as possibly undefined, which its
    // own Preset type rejects under exactOptionalPropertyTypes
    {
      ...presetPanda,
      theme: {
        ...presetPanda.theme,
        tokens: {
          ...presetPanda.theme.tokens,
          fonts: presetPanda.theme.tokens.fonts ?? {},
          fontSizes: presetPanda.theme.tokens.fontSizes ?? {},
          fontWeights: presetPanda.theme.tokens.fontWeights ?? {},
          letterSpacings: presetPanda.theme.tokens.letterSpacings ?? {},
          lineHeights: presetPanda.theme.tokens.lineHeights ?? {},
        },
      },
    },
  ],
  theme: {
    extend: {
      keyframes: {
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        fadeOut: {
          from: { opacity: '1' },
          to: { opacity: '0' },
        },
        floatUp: {
          from: { opacity: '1', transform: 'translateY(0)' },
          '60%': { opacity: '1' },
          to: { opacity: '0', transform: 'translateY(-250%)' },
        },
        slideInFromBottom: {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'translateY(0)' },
        },
        slideOutToBottom: {
          from: { transform: 'translateY(0)' },
          to: { transform: 'translateY(100vh)' },
        },
      },
      semanticTokens: {
        colors: {
          accent: {
            aether: { value: '#a78bfa' },
            barrier: { value: '#7dd3fc' },
            damage: {
              cold: { value: '#60a5fa' },
              fire: { value: '#fb7185' },
              lightning: { value: '#fbbf24' },
              mind: { value: '#e879f9' },
              physical: { value: '{colors.ink.300}' },
              poison: { value: '#4ade80' },
              void: { value: '#a78bfa' },
            },
            enemy: { value: '#fb7185' },
            rarity: {
              artisan: { value: '#a78bfa' },
              enhanced: { value: '#60a5fa' },
              normal: { value: '{colors.ink.300}' },
              unique: { value: '#f472b6' },
            },
            self: { value: '#e5c79c' },
            selfDeep: { value: '#d8a56e' },
            world: { value: '#5eead4' },
            worldBright: { value: '#7ff0e2' },
            worldDeep: { value: '#2dd4bf' },
          },
          bg: {
            canvas: { value: '#05070f' },
            panel: { value: '{colors.ink.900}' },
            panelElevated: { value: '{colors.ink.800}' },
          },
          border: {
            DEFAULT: { value: 'rgba(94, 234, 212, 0.12)' },
            danger: { value: 'rgba(251, 113, 133, 0.4)' },
            strong: { value: 'rgba(94, 234, 212, 0.18)' },
            subtle: { value: 'rgba(94, 234, 212, 0.07)' },
          },

          // three.js materials take these as raw hex from a map generated at codegen, so each must
          // resolve to #rrggbb within this preset; preset-panda's palette is oklch, which three.js
          // cannot parse
          scene: {
            avatarPlaceholder: { value: '{colors.accent.selfDeep}' },
            biome1: { value: '#4b5a4e' },
            biome2: { value: '#5a5440' },
            biome3: { value: '#3f4a57' },
            biome4: { value: '#54474f' },
            fogShroud: { value: '#282d38' },
            ground: { value: '#3d424d' },
            modifierOverlay: { value: '#c9a86a' },
            nodeBase: { value: '#cbd5e1' },
            nodeDimmed: { value: '#475569' },
            nodeSelected: { value: '{colors.accent.barrier}' },
            respiteBlock: { value: '{colors.ink.400}' },
            worldmapEdge: { value: '#64748b' },
          },
          text: {
            danger: { value: '#fb7185' },
            emphasis: { value: '#cfe9e3' },
            faint: { value: '{colors.ink.600}' },
            heading: { value: '{colors.ink.50}' },
            muted: { value: '{colors.ink.400}' },
            primary: { value: '{colors.ink.200}' },
          },
        },
      },
      tokens: {
        colors: {
          ink: {
            50: { value: '#eef2fa' },
            100: { value: '#dbe3ef' },
            200: { value: '#c3cee0' },
            300: { value: '#9fb0c9' },
            400: { value: '#8fa0c2' },
            500: { value: '#66738c' },
            600: { value: '#5b6b8a' },
            700: { value: '#3f4b60' },
            800: { value: '#171b28' },
            900: { value: '#0a0e18' },
            950: { value: '#05070f' },
          },
        },
        fontSizes: {
          '2xs': { value: '0.625rem' },
        },
        fonts: {
          display: { value: "'Chakra Petch', sans-serif" },
          mono: { value: "'IBM Plex Mono', monospace" },
          sans: { value: "'Manrope', sans-serif" },
        },
        sizes: {
          contentMax: { value: '120rem' },
          panelMin: { value: '6rem' },
          rail: { value: '4rem' },
          tileMin: { value: '9rem' },
        },
      },
    },
  },
  utilities: {
    extend: {
      marginX: {
        className: 'mx',
        transform(value: string) {
          return {
            marginLeft: value,
            marginRight: value,
          };
        },
        values: 'spacing',
      },
      marginY: {
        className: 'my',
        transform(value: string) {
          return {
            marginBottom: value,
            marginTop: value,
          };
        },
        values: 'spacing',
      },
      paddingX: {
        className: 'px',
        transform(value: string) {
          return {
            paddingLeft: value,
            paddingRight: value,
          };
        },
        values: 'spacing',
      },
      paddingY: {
        className: 'py',
        transform(value: string) {
          return {
            paddingBottom: value,
            paddingTop: value,
          };
        },
        values: 'spacing',
      },
    },
  },
});
