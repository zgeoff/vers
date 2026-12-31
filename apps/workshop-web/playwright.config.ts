import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// Each worker process reads this file again, and takes the folder that the first read made.
process.env['WORKSHOP_FOLDER'] ??= mkdtempSync(join(tmpdir(), 'vers-workshop-page-'));

const env = {
  WORKSHOP_FOLDER: process.env['WORKSHOP_FOLDER'],
  WORKSHOP_PORT: '43171',
  PLAYER_PORT: '43172',
};

export default defineConfig({
  testDir: 'e2e',
  outputDir: '.test-results',
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${env.WORKSHOP_PORT}`,
    viewport: { width: 1440, height: 1000 },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'bun e2e/start-test-workshop.ts',
    url: `http://127.0.0.1:${env.PLAYER_PORT}/state`,
    env,
  },
});
