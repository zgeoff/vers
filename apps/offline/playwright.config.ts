import { defineConfig } from '@playwright/test';

// Linux hands out ports from 32768 up to outgoing connections, so a server's fixed port sits below
const baseURL = 'http://127.0.0.1:23167';
const executablePath = process.env['CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'e2e',
  outputDir: '.test-results',
  workers: 1,
  use: { baseURL },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: executablePath === undefined ? {} : { executablePath },
      },
    },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: [
    {
      command:
        'bun run build && bun build ../../testing/sqlite-test/src/sqlite-worker.ts --outdir=dist --target=browser && bun src/bin/serve.ts',
      url: baseURL,
    },
    {
      command: 'bun run --cwd ../../testing/sqlite-test trial',
      url: 'http://127.0.0.1:23168/trial.html',
    },
    {
      command: 'bun run --cwd ../../testing/device-browser-test trial',
      url: 'http://127.0.0.1:23169/store-trial.html',
    },
  ],
});
