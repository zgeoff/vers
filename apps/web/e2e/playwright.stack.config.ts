import { defineConfig, devices } from '@playwright/test';
import type { E2EOptions } from '../src/test-utils/types';

export default defineConfig<E2EOptions>({
  expect: {
    timeout: 10 * 1000,
  },
  globalSetup: '../src/test-utils/setup-image-stack.ts',
  outputDir: '../.stack-test-results',
  testDir: './',

  // what a release must do with no part of the original game running
  testMatch:
    /(?:enforce-account-form-limit|journey-(?:app-sign-in|local-play|signup)|runtime-analytics-tracker|start-production-boot)\.test\.ts/u,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  // CI's default dot reporter prints no per-test durations; list prints each test's time, which
  // the timeout below is set from
  reporter: 'list',
  retries: process.env['CI'] === undefined ? 0 : 1,
  timeout: 60 * 1000,

  // journey-local-play draws the live map, so it needs a machine with nothing beside it
  workers: 1,
  use: {
    baseURL: process.env['STACK_BASE_URL'],
    codeSource: 'stack',
    resendStubURL: process.env['RESEND_STUB_URL'],
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
