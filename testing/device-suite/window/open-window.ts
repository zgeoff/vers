import { copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitFor } from '@zgeoff/testing';
import { $ } from 'bun';
import { z } from 'zod';

const RELEASE = join(import.meta.dir, '../../../apps/desktop/src-tauri/target/release');
const PORT = 4545;

// under the limit of a test, so a wait that fails says what it waited for
const WAIT_MS = 10_000;
const sessionSchema = z.object({ value: z.object({ sessionId: z.string() }) });
const textSchema = z.object({ value: z.string() });
const elementSchema = z.object({ value: z.record(z.string(), z.string()) });
const pictureSchema = z.object({ value: z.base64() });

// The app's own window, from a folder that holds the app and the `data` that it keeps. WebKit's driver
// starts it, reads its page and uses it as a person does.
export async function openWindow(folder: string) {
  const app = join(folder, 'vers-desktop');
  const program = join(folder, 'vers-program');

  const env = {
    ...process.env,
    XDG_DATA_HOME: join(folder, 'data'),
    TAURI_WEBVIEW_AUTOMATION: 'true',
  };

  // the system can hold the last window's files for a moment after it closes
  rmSync(app, { force: true });
  rmSync(program, { force: true });
  copyFileSync(join(RELEASE, 'vers-desktop'), app);
  copyFileSync(join(RELEASE, 'vers-program'), program);

  const driver = Bun.spawn(['WebKitWebDriver', `--port=${PORT}`], {
    env,
    stdout: 'inherit',
    stderr: 'inherit',
  });

  await waitFor(() => sendToDriver('GET', '/status'));

  const opened = await sendToDriver('POST', '/session', {
    capabilities: {
      alwaysMatch: { 'webkitgtk:browserOptions': { binary: app, args: [] } },
    },
  });

  const session = `/session/${sessionSchema.parse(opened).value.sessionId}`;

  const readText = async () => {
    const answer = await sendToDriver('POST', `${session}/execute/sync`, {
      script: 'return document.body.innerText',
      args: [],
    });

    return textSchema.parse(answer).value;
  };

  // acts on the element once it is there and has stopped moving, as a drawer does when it is open
  const callElement = (path: string, action: string, input: object) => {
    let lastPlace: unknown = null;

    return waitFor(
      async () => {
        const found = await sendToDriver('POST', `${session}/element`, {
          using: 'xpath',
          value: path,
        });

        const [id] = Object.values(elementSchema.parse(found).value);

        const place = await sendToDriver('GET', `${session}/element/${id}/rect`);

        const isStill = Bun.deepEquals(place, lastPlace);

        lastPlace = place;

        if (!isStill) {
          throw new Error(`${path} still moves`);
        }

        await sendToDriver('POST', `${session}/element/${id}/${action}`, input);
      },
      { timeoutMs: WAIT_MS, intervalMs: 50, label: path },
    );
  };

  return {
    press: (name: string) =>
      callElement(
        `//*[self::a or self::button][not(@disabled)][normalize-space()="${name}" or starts-with(@aria-label, "${name}")]`,
        'click',
        {},
      ),
    type: (text: string) => callElement('//input[@type="text" or not(@type)]', 'value', { text }),

    // the first match in the page's text
    waitForText: (wanted: RegExp) =>
      waitFor(
        async () => {
          const text = await readText();

          const found = wanted.exec(text)?.[0];

          if (found === undefined) {
            throw new Error(`The window shows no ${String(wanted)}: ${text}`);
          }

          return found;
        },
        { timeoutMs: WAIT_MS },
      ),
    openAgain: () => Bun.spawn([app], { env, stdout: 'inherit', stderr: 'inherit' }).exited,
    killProgram: () => $`pkill -9 -f ${program}`.quiet(),
    waitUntilClosed: () =>
      waitFor(async () => {
        const left = await $`pgrep -f ${folder}/vers-`.nothrow().text();

        if (left !== '') {
          throw new Error(`The app still runs as ${left}`);
        }
      }),
    writePicture: async (path: string) => {
      const answer = await sendToDriver('GET', `${session}/screenshot`);

      writeFileSync(path, Buffer.from(pictureSchema.parse(answer).value, 'base64'));
    },
    close: () => sendToDriver('DELETE', session),
    stop: async () => {
      driver.kill();

      await driver.exited;
    },
  };
}

async function sendToDriver(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  if (!response.ok) {
    throw new Error(`${method} ${path}: ${await response.text()}`);
  }

  return response.json();
}
