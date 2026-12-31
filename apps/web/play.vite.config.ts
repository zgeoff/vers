import babel from '@rolldown/plugin-babel';
import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// the bundler hoists a shared chunk above the entry's body, so a schema built in one would probe
// eval before the entry's jitless call ran; one chunk for both keeps the call ahead of every schema
const output = {
  codeSplitting: {
    groups: [{ name: 'zod', test: /node_modules\/zod\/|\/disable-zod-jit\.ts$/u }],
  },
};

// The game's page: static files with no server code, which the web server gives under /play. The
// main build runs after this one, and sends the source maps of both.
// the maps are only for the upload to the error tracker
const isUploading = (process.env['SENTRY_AUTH_TOKEN'] ?? '') !== '';

export default defineConfig({
  base: '/play/',
  build: {
    // the page's policy refuses a `data:` font
    assetsInlineLimit: 0,

    // the folders match the address, so the server finds each file by its path
    outDir: 'dist/page/play',
    emptyOutDir: true,
    rolldownOptions: { input: 'play.html', output },
    sourcemap: isUploading ? 'hidden' : false,
  },
  plugins: [viteReact(), babel({ presets: [reactCompilerPreset()] })],
  publicDir: false,
  resolve: {
    // the design system's react comes through another path, and the page needs one copy
    dedupe: ['react', 'react-dom'],
  },
  worker: { format: 'es', rolldownOptions: { output } },
});
