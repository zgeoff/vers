import { defineConfig, devices } from '@playwright/test';
import { loadE2EEnvironment } from '../src/test-utils/load-e2e-environment';
import type { E2EOptions } from '../src/test-utils/types';

// each draws the live map, so it needs a machine with nothing beside it, and starts servers of its own
const RENDERER_SPEC = /journey-(?:local-play|signup)\.test\.ts/u;

// it calls the accounts service's own paths, which the mock services don't answer
const STACK_SPEC = /journey-app-sign-in\.test\.ts/u;
const environment = loadE2EEnvironment();

export default defineConfig<E2EOptions>({
  expect: {
    timeout: 10 * 1000,
  },
  fullyParallel: true,
  outputDir: '../.test-results',
  testDir: './',
  testMatch: /.*\.test\.ts/u,
  projects: [
    {
      name: 'chromium',
      testIgnore: [RENDERER_SPEC, STACK_SPEC],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // the live canvas's software GL starves whatever spec runs beside it, so this project waits
      // for the other specs to finish and runs its own specs one at a time
      dependencies: ['chromium'],
      name: 'chromium-renderer',
      testMatch: RENDERER_SPEC,
      use: { ...devices['Desktop Chrome'] },
      workers: 1,
    },
  ],

  // CI's default dot reporter prints no per-test durations; list prints each test's time, which
  // the timeout below is set from
  reporter: 'list',

  // retries are unsound here: the mock db persists across attempts, so a
  // retry of any mutating spec replays against already-mutated state (a
  // changed password, a live session) and fails differently
  retries: 0,
  timeout: 30 * 1000,
  use: {
    baseURL: environment.baseURL,
    codeSource: 'mock',

    // serve-mock-services.ts binds its listener to this origin
    mockAccountsURL: process.env['ACCOUNTS_SERVICE_URL'] ?? 'http://localhost:3002',

    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [...environment.webServer],

  // CI runners have 4 cores shared with the web server and the mock services
  ...(process.env['CI'] !== undefined && { workers: 2 }),
});
