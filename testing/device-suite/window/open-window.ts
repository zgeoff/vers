import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitFor } from '@zgeoff/testing';
import { $ } from 'bun';
import { z } from 'zod';

const RELEASE = join(import.meta.dir, '../../../apps/desktop/src-tauri/target/release');
const PORT = 4545;
const sessionSchema = z.object({ value: z.object({ sessionId: z.string() }) });
const textSchema = z.object({ value: z.string() });

interface WindowParts {
  // stands in for the app's own program, and has a clock that a test moves
  readonly program: string;
  readonly saveFolder: string;
  readonly origin: string;
}

// The app's own window, on a save that the test made. WebKit's driver starts it and reads its page.
export async function openWindow(parts: WindowParts) {
  const folder = mkdtempSync(join(tmpdir(), 'vers-window-'));
  const program = join(folder, 'vers-program');
  const data = join(folder, 'data');

  mkdirSync(join(data, 'com.versidle.desktop'), { recursive: true });
  symlinkSync(parts.saveFolder, join(data, 'com.versidle.desktop/save'));
  copyFileSync(join(RELEASE, 'vers-desktop'), join(folder, 'vers-desktop'));
  copyFileSync(parts.program, program);

  const driver = Bun.spawn(['WebKitWebDriver', `--port=${PORT}`], {
    env: {
      ...process.env,
      XDG_DATA_HOME: data,
      SUITE_ORIGIN: parts.origin,
      TAURI_WEBVIEW_AUTOMATION: 'true',

      // a runner has no graphics card
      WEBKIT_DISABLE_DMABUF_RENDERER: '1',
    },
    stdout: 'inherit',
    stderr: 'inherit',
  });

  await waitFor(() => sendToDriver('GET', '/status'));

  const opened = await sendToDriver('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        'webkitgtk:browserOptions': { binary: join(folder, 'vers-desktop'), args: [] },
      },
    },
  });

  const session = `/session/${sessionSchema.parse(opened).value.sessionId}`;

  return {
    readText: async () => {
      const answer = await sendToDriver('POST', `${session}/execute/sync`, {
        script: 'return document.body.innerText',
        args: [],
      });

      return textSchema.parse(answer).value;
    },
    reload: () => sendToDriver('POST', `${session}/refresh`, {}),
    readProgramIDs: async () => {
      const found = await $`pgrep -f ${program}`.nothrow().text();

      return found.split('\n').filter((line) => line !== '');
    },
    close: () => sendToDriver('DELETE', session),
    stop: async () => {
      driver.kill();

      await driver.exited;

      rmSync(folder, { recursive: true, force: true });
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
