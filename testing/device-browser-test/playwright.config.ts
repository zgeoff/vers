import { defineConfig } from '@playwright/test';

const executablePath = process.env['CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'e2e',
  outputDir: '.test-results',
  workers: 1,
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

  // Below 32768: Linux picks no source port there, so a poll of a port that nothing listens on yet
  // can't connect to itself and hold the port that its server then fails to bind.
  webServer: [
    {
      command: 'bun run --cwd ../sqlite-test trial',
      url: 'http://127.0.0.1:23168/trial.html',
    },
    {
      command: 'bun run trial',
      url: 'http://127.0.0.1:23169/store-trial.html',
    },
  ],
});
