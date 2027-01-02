import { defineConfig } from '@pandacss/dev';
import { gameTransitions, preset } from '@vers/panda-preset';

export default defineConfig({
  exclude: [],
  globalCss: gameTransitions,
  include: [
    '../../libs/design-system/src/**/*.{ts,tsx}',
    '../../modules/game-client/src/**/*.{ts,tsx}',
  ],
  jsxFramework: 'react',
  outdir: 'src/styled-system',
  preflight: true,
  presets: [preset],
  shorthands: false,
});
