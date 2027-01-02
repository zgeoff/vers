import { test as base } from '@playwright/test';
import { createOwnedBrowser } from './create-owned-browser';

interface BrowserFixtures {
  readonly owned: ReturnType<typeof createOwnedBrowser>;
}

export const test = base.extend<BrowserFixtures>({
  context: async ({ browserName, context, playwright, baseURL }, runTest) => {
    if (browserName !== 'webkit') {
      await runTest(context);

      return;
    }

    if (baseURL === undefined) {
      throw new Error('Each suite sets the base URL of its page');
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
  owned: async ({ browserName, launchOptions, playwright, baseURL }, runTest) => {
    if (baseURL === undefined) {
      throw new Error('Each suite sets the base URL of its page');
    }

    const owned = createOwnedBrowser(playwright[browserName], { ...launchOptions, baseURL });

    try {
      await runTest(owned);
    } finally {
      await owned.remove();
    }
  },
});
