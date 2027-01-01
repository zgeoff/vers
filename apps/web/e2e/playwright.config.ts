import { defineConfig, devices } from '@playwright/test';
import { loadE2EEnvironment } from '../src/test-utils/load-e2e-environment';
import type { E2EOptions, MockActivityOptions } from '../src/test-utils/test';

const CROSS_ENGINE_CORPUS_SPEC = /compat-cross-engine-corpus\.test\.ts/u;

// only the live world map reveals nodes and caches their start inputs, so a spec that starts an
// activity at a node runs against an artifact with the renderer on, built with
// VITE_SIM_ENGINE_HASH set, as CI's e2e step sets it. play-local-stack starts servers of its own,
// and draws the new game's map, which needs the same quiet machine.
const RENDERER_SPEC =
  /(?:build-offline|enforce-offline-refusal|journey-offline-navigation|play-local-stack|recover-offline-(?:engagement|opening|reload|run-end)|stop-offline)\.test\.ts/u;

// it calls the accounts service's own paths, which the mock services don't answer
const STACK_SPEC = /journey-app-sign-in\.test\.ts/u;
const RENDERER_BASE_URL = process.env['RENDERER_BASE_URL'] ?? 'http://localhost:3100';

const environment = loadE2EEnvironment({
  appWebEnv: {
    // the live WebGPU/R3F canvas blocks the main thread long enough under CI's software-GL to
    // drop nav clicks; the placeholder canvas keeps every canvas-lifecycle assertion valid
    FEATURE_GAME_RENDERER: 'false',
  },
  defaultAppWebBaseURL: RENDERER_BASE_URL,
});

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
      testIgnore: [RENDERER_SPEC, STACK_SPEC],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // the live canvas's software GL starves whatever spec runs beside it, so this project waits
      // for the placeholder specs to finish and runs its own specs one at a time
      dependencies: ['chromium'],
      name: 'chromium-renderer',
      testMatch: RENDERER_SPEC,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: RENDERER_BASE_URL,
      },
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

  // CI runners have 4 cores shared with both webServers; more workers than this starves the
  // canvas specs' software-GL rendering
  ...(process.env['CI'] !== undefined && { workers: 2 }),
});
