import { chromium } from '@playwright/test';
import { waitFor } from '@zgeoff/testing';
import { $ } from 'bun';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { WEB_VIEW_PORT } from './constants';
import type { WindowDriver, WindowParts } from './types';

// under the helper's own wait, which then tries again
const TRY_MS = 1000;

// Opens the window, whose web view is Chromium, and reaches its page as Playwright reaches a browser.
export async function openWindowsDriver(parts: WindowParts): Promise<WindowDriver> {
  const app = Bun.spawn([parts.app], { env: parts.env, stdout: 'inherit', stderr: 'inherit' });

  const browser = await waitFor(
    () => chromium.connectOverCDP(`http://127.0.0.1:${WEB_VIEW_PORT}`),
    {
      timeoutMs: 30_000,
    },
  );

  const page = await waitFor(() => {
    const [found] = browser.contexts().flatMap((context) => context.pages());

    invariant(found, 'The window has no page yet');

    return found;
  });

  return {
    readText: async () => {
      const text = await page.evaluate('document.body.innerText');

      return z.string().parse(text);
    },
    click: async (path) => {
      const element = page.locator(`xpath=${path}`).first();

      // Only this part is tried again. A press that loads the page anew can take longer, and a second
      // one would look for a button that is gone.
      await element.click({ trial: true, timeout: TRY_MS });
      await element.click();
    },
    type: (path, text) => page.locator(`xpath=${path}`).first().fill(text, { timeout: TRY_MS }),
    readPicture: () => page.screenshot(),

    // the system asks the window to close, as its button does
    close: () => $`taskkill /PID ${app.pid}`.quiet(),
    stop: () => browser.close(),
  };
}
