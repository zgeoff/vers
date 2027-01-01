import { defineConfig, devices } from '@playwright/test';
import { loadE2EEnvironment } from '../src/test-utils/load-e2e-environment';
import type { E2EOptions } from '../src/test-utils/types';

// no FEATURE_GAME_RENDERER override here: unlike the default config, a benchmark's whole point is
// measuring the real WebGPU/R3F canvas, not the placeholder
const environment = loadE2EEnvironment({});

export default defineConfig<E2EOptions>({
  expect: {
    timeout: 10 * 1000,
  },
  fullyParallel: false,
  outputDir: '../.bench-test-results',
  testDir: '../bench',
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],

        // best-effort GPU acceleration under headless Chromium; run with `--headed` for numbers
        // that reflect a real compositor instead of software rendering
        launchOptions: {
          args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
        },
      },
    },
  ],
  retries: 0,
  timeout: 120 * 1000,
  use: {
    baseURL: environment.baseURL,
    codeSource: 'mock',
    mockAccountsURL: process.env['ACCOUNTS_SERVICE_URL'] ?? 'http://localhost:3002',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [...environment.webServer],
});
