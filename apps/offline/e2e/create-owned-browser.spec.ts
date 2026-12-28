import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect } from '@playwright/test';
import { createOwnedBrowser } from './create-owned-browser';
import { test } from './test';

test.skip(
  ({ browserName }) => browserName !== 'firefox' || process.platform !== 'linux',
  'Firefox on Linux starts with one program, so a script can stand in for it',
);

test("it refuses to stop a browser when the launcher's PID is a script's", async ({
  playwright,
  launchOptions,
}, testInfo) => {
  const script = testInfo.outputPath('start-firefox');
  const program = playwright.firefox.executablePath();

  mkdirSync(dirname(script), { recursive: true });

  // With no exec, the shell keeps the PID and Firefox runs as its child
  writeFileSync(script, `#!/bin/sh\n"${program}" "$@"\n`, { mode: 0o700 });

  const owned = createOwnedBrowser(playwright.firefox, {
    ...launchOptions,
    executablePath: script,
    baseURL: 'http://127.0.0.1:43169',
  });

  try {
    const context = await owned.open();
    const page = await context.newPage();

    await expect(owned.stop()).rejects.toThrow("A launcher's PID isn't the browser's");

    const answer = await page.evaluate('6 * 7');

    expect(answer).toBe(42);
  } finally {
    await owned.remove();
  }
});
