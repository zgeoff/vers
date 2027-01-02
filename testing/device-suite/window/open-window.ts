import { writeFileSync } from 'node:fs';
import { waitFor } from '@zgeoff/testing';
import { openLinuxDriver } from './open-linux-driver';
import { openWindowsDriver } from './open-windows-driver';
import type { WindowParts } from './types';

// under the limit of a test, so a wait that fails says what it waited for
const WAIT_MS = 10_000;

// The app's own window, which a test uses as a person does.
export async function openWindow(parts: WindowParts) {
  const open = process.platform === 'win32' ? openWindowsDriver : openLinuxDriver;

  const driver = await open(parts);

  return {
    press: (name: string) =>
      waitFor(() => driver.click(buildPressPath(name)), {
        timeoutMs: WAIT_MS,
        intervalMs: 50,
        label: name,
      }),

    // until nothing that a person can press has the name
    waitUntilGone: (name: string) =>
      waitFor(
        async () => {
          const count = await driver.countElements(buildPressPath(name));

          if (count > 0) {
            throw new Error(`The window still offers ${name}`);
          }
        },
        { timeoutMs: WAIT_MS },
      ),
    type: (text: string) =>
      waitFor(() => driver.type('//input[@type="text" or not(@type)]', text), {
        timeoutMs: WAIT_MS,
        intervalMs: 50,
      }),

    // the first match in the page's text
    waitForText: (wanted: RegExp) =>
      waitFor(
        async () => {
          const text = await driver.readText();

          const found = wanted.exec(text)?.[0];

          if (found === undefined) {
            throw new Error(`The window shows no ${String(wanted)}: ${text}`);
          }

          return found;
        },
        { timeoutMs: WAIT_MS },
      ),
    writePicture: async (path: string) => {
      const picture = await driver.readPicture();

      writeFileSync(path, picture);
    },
    readText: driver.readText,
    close: driver.close,
    stop: driver.stop,
  };
}

function buildPressPath(name: string): string {
  return `//*[self::a or self::button][not(@disabled)][normalize-space()="${name}" or starts-with(@aria-label, "${name}")]`;
}
