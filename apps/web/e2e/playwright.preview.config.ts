import { defineConfig } from '@playwright/test';

const executablePath = process.env['RULES_CHROME'];

export default defineConfig({
  testMatch: ['**/fight.spec.ts', '**/activity.spec.ts'],
  workers: 1,
  projects: [
    { name: 'phone', use: { viewport: { width: 360, height: 640 } } },
    { name: 'desktop', use: { viewport: { width: 900, height: 680 } } },
  ],
  use: {
    launchOptions: executablePath !== undefined && executablePath !== '' ? { executablePath } : {},
  },
});
