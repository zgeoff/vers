import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// The suite deletes drafts, so it never takes the folder that WORKSHOP_FOLDER names for a person.
// Each worker process reads this file again, and takes the folder that the first read made.
process.env['WORKSHOP_TEST_FOLDER'] ??= mkdtempSync(join(tmpdir(), 'vers-workshop-page-'));

// The ports sit below 32768, where Linux hands out no port to a listener on port 0 or to an
// outgoing connection: the world that the suite starts binds its services on port 0 first.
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
