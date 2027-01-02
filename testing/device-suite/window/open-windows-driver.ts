import { chromium } from '@playwright/test';
import { waitFor } from '@zgeoff/testing';
import { $ } from 'bun';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import type { WindowDriver, WindowParts } from './types';

// The `desktop` job of `main.yml` has the web view listen here, through a policy of the system. An
// administrator's program, as each one is on CI, can't ask for that in its environment.
const PORT = 4546;

// under the helper's own wait, which then tries again
const TRY_MS = 1000;

// Opens the window, whose web view is Chromium, and reaches its page as Playwright reaches a browser.
export async function openWindowsDriver(parts: WindowParts): Promise<WindowDriver> {
  const app = Bun.spawn([parts.app], { env: parts.env, stdout: 'inherit', stderr: 'inherit' });

  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`), {
    timeoutMs: 30_000,
  });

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
