import { defineConfig, devices } from '@playwright/test';
import { loadE2EEnvironment } from '../src/test-utils/load-e2e-environment';
import type { E2EOptions, MockActivityOptions } from '../src/test-utils/types';

const CROSS_ENGINE_CORPUS_SPEC = /compat-cross-engine-corpus\.test\.ts/u;

// each draws the live map, so it needs a machine with nothing beside it, and starts servers of its own
const RENDERER_SPEC = /journey-(?:local-play|signup)\.test\.ts/u;

// it calls the accounts service's own paths, which the mock services don't answer
const STACK_SPEC = /journey-app-sign-in\.test\.ts/u;

// each opens a screen of the original game, and the site answers that address with the game at /play
const ORIGINAL_GAME_SPEC =
  /(?:build-offline|compat-web-locks-fallback|enforce-offline-refusal|journey-(?:avatar-roster|offline-navigation)|recover-[\w-]+|runtime-(?:avatar-satellite|canvas-persistence|device-[\w-]+)|start-game|stop-offline)\.test\.ts/u;

const environment = loadE2EEnvironment();

export default defineConfig<E2EOptions & MockActivityOptions>({
  expect: {
    timeout: 10 * 1000,
  },
  fullyParallel: true,
  globalSetup: '../src/test-utils/setup-corpus-artifacts.ts',
  outputDir: '../.test-results',
  testDir: './',
  testMatch: /.*\.test\.ts/u,
  projects: [
    {
      name: 'chromium',
      testIgnore: [RENDERER_SPEC, STACK_SPEC, ORIGINAL_GAME_SPEC],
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
    {
      name: 'firefox',
      testMatch: CROSS_ENGINE_CORPUS_SPEC,
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: CROSS_ENGINE_CORPUS_SPEC,
      use: { ...devices['Desktop Safari'] },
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

    // serve-mock-services.ts binds the activity listener to this origin
    mockActivityURL: process.env['ACTIVITY_SERVICE_URL'] ?? 'http://localhost:3006',

    // serve-mock-services.ts binds the accounts listener to this origin
    mockAccountsURL: process.env['ACCOUNTS_SERVICE_URL'] ?? 'http://localhost:3002',

    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [...environment.webServer],

  // CI runners have 4 cores shared with the web server and the mock services
  ...(process.env['CI'] !== undefined && { workers: 2 }),
});
