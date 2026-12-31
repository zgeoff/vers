import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { SET_PREFIX } from './src/play/copy/constants';
import { readPlayBuild } from './src/play/copy/read-play-build';

// The service worker of the game's page, which saves the files that play.vite.config.ts has written.
// It is a build of its own, because it names every one of those files and shares none.
export default defineConfig({
  base: '/play/',
  build: {
    outDir: 'dist/page/play',
    emptyOutDir: false,
    rolldownOptions: {
      input: {
        'service-worker': 'src/start-service-worker.ts',
        'service-worker-removal': 'src/start-service-worker-removal.ts',
      },

      // a browser finds a service worker by its address, so its name never changes
      output: { entryFileNames: '[name].js' },
    },
  },
  plugins: [
    {
      name: 'play-build',
      config: (config) => {
        const folder = resolve(import.meta.dirname, config.build?.outDir ?? '');

        return {
          define: {
            PLAY_BUILD: JSON.stringify(readPlayBuild(folder)),
            PLAY_SET_PREFIX: JSON.stringify(SET_PREFIX),
          },
        };
      },
    },
  ],
  publicDir: false,
});
