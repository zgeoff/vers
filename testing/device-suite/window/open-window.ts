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
    press: (name: string) => {
      const path = `//*[self::a or self::button][not(@disabled)][normalize-space()="${name}" or starts-with(@aria-label, "${name}")]`;

      return waitFor(
        async () => {
          try {
            await driver.click(path);
          } catch (error) {
            const text = await driver.readText();

            throw new Error(`The window takes no press on ${name}: ${text}`, { cause: error });
          }
        },
        { timeoutMs: WAIT_MS, intervalMs: 50 },
      );
    },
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
