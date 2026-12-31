import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// The suite deletes drafts, so it never takes the folder that WORKSHOP_FOLDER names for a person.
// Each worker process reads this file again, and takes the folder that the first read made.
process.env['WORKSHOP_TEST_FOLDER'] ??= mkdtempSync(join(tmpdir(), 'vers-workshop-page-'));

// Below 32768: Linux picks no source port there, so a poll of a port that nothing listens on yet
// can't connect to itself and hold the port that its server then fails to bind.
const env = {
  WORKSHOP_FOLDER: process.env['WORKSHOP_TEST_FOLDER'],
  WORKSHOP_PORT: '23171',
  PLAYER_PORT: '23172',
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
