import { chromium, firefox, webkit } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';

const name = process.env['DEVICE_HOST']?.split('-')[0] ?? 'chromium';

// the desktop app's page shows in Chromium, which is what its window has on Windows
const types = { chromium, firefox, webkit, desktop: chromium };
const type = Object.entries(types).find(([known]) => known === name)?.[1];

if (!type) {
  throw new Error(`No such browser: ${name}`);
}

// Launched as the file loads, so no test's time counts it. Without a graphics card, Firefox draws in
// 3D only on a display, which xvfb-run gives it.
const browser = await type.launch({ headless: name !== 'firefox' });

// Opens a context with a save of its own, as another device has. WebKit lets no private window keep
// the files of an offline game, and each context that Playwright makes is one. A context with a
// profile of its own takes longer to start, so only offline play asks for it.
export function openContext(canPlayOffline: boolean): Promise<BrowserContext> {
  const settings = { viewport: { width: 1280, height: 720 } };

  return canPlayOffline && name === 'webkit'
    ? webkit.launchPersistentContext('', settings)
    : browser.newContext(settings);
}
