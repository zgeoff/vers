import type { BrowserContext, Page } from '@playwright/test';
import { errors } from '@playwright/test';

interface TrialPageOptions {
  readonly prepare?: (page: Page) => Promise<void>;
}

const ATTEMPTS = 3;
const NAVIGATION_TIMEOUT_MS = 8000;

// The trial sends Cross-Origin-Opener-Policy, and WebKit on Linux under load sometimes never ends
// the process swap that it causes (microsoft/playwright#42957, WebKit bug 325840). A retry on the
// same page stays stuck, and a new page gets past it.
export async function openTrialPage(
  context: BrowserContext,
  url: string,
  options: TrialPageOptions = {},
): Promise<Page> {
  for (let attempt = 1; ; attempt += 1) {
    const page = await context.newPage();

    await options.prepare?.(page);

    try {
      await page.goto(url, { timeout: NAVIGATION_TIMEOUT_MS });

      return page;
    } catch (error) {
      await page.close();

      if (!(error instanceof errors.TimeoutError) || attempt === ATTEMPTS) {
        throw error;
      }
    }
  }
}
