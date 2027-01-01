import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const executablePath =
  process.env['RULES_CHROME'] ??
  (existsSync('/usr/local/bin/chromium') ? '/usr/local/bin/chromium' : undefined);

export default defineConfig({
  testMatch: ['**/fight.spec.ts', '**/activity.spec.ts', '**/lifecycle.spec.ts', '*/**/*.spec.ts'],
  workers: 1,
  outputDir: '../.preview-test-results',
  projects: [
    { name: 'phone', use: { viewport: { width: 360, height: 640 } } },
    { name: 'desktop', use: { viewport: { width: 900, height: 680 } } },
  ],
  use: {
    launchOptions: executablePath !== undefined && executablePath !== '' ? { executablePath } : {},
  },
});
