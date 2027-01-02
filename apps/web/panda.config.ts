import { defineConfig } from '@pandacss/dev';
import { gameTransitions, preset } from '@vers/panda-preset';
import { styledSources } from './src/styled-sources';

export default defineConfig({
  exclude: [],
  globalCss: gameTransitions,
  include: styledSources,
  jsxFramework: 'react',
  outdir: 'src/styled-system',
  preflight: true,
  presets: [preset],
  shorthands: false,
});
