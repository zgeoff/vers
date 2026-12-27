import { test as base } from '@playwright/test';

export const test = base.extend({
  context: async ({ browserName, context, playwright, baseURL }, runTest) => {
    if (browserName !== 'webkit') {
      await runTest(context);

      return;
    }

    if (baseURL === undefined) {
      throw new Error('The offline suite requires a base URL');
    }

    // WebKit's private contexts cannot open OPFS. An empty path creates a fresh
    // temporary profile for each test, removed when its context closes.
    const profile = await playwright.webkit.launchPersistentContext('', { baseURL });

    try {
      await runTest(profile);
    } finally {
      await profile.close();
    }
  },
});
