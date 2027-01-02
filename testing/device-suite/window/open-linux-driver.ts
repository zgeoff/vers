import { waitFor } from '@zgeoff/testing';
import { z } from 'zod';
import type { WindowDriver, WindowParts } from './types';

const PORT = 4545;
const sessionSchema = z.object({ value: z.object({ sessionId: z.string() }) });
const textSchema = z.object({ value: z.string() });
const elementSchema = z.object({ value: z.record(z.string(), z.string()) });
const listSchema = z.object({ value: z.array(z.unknown()) });
const pictureSchema = z.object({ value: z.base64() });

// Opens the window through WebKit's own driver, which starts the app.
export async function openLinuxDriver(parts: WindowParts): Promise<WindowDriver> {
  const driver = Bun.spawn(['WebKitWebDriver', `--port=${PORT}`], {
    env: { ...parts.env, TAURI_WEBVIEW_AUTOMATION: 'true' },
    stdout: 'inherit',
    stderr: 'inherit',
  });

  await waitFor(() => sendToDriver('GET', '/status'));

  const opened = await sendToDriver('POST', '/session', {
    capabilities: {
      alwaysMatch: { 'webkitgtk:browserOptions': { binary: parts.app, args: [] } },
    },
  });

  const session = `/session/${sessionSchema.parse(opened).value.sessionId}`;
  let lastPlace: unknown = null;

  // a drawer that still opens carries its buttons along
  const readStill = async (path: string) => {
    const found = await sendToDriver('POST', `${session}/element`, { using: 'xpath', value: path });

    const [id] = Object.values(elementSchema.parse(found).value);

    const place = await sendToDriver('GET', `${session}/element/${id}/rect`);

    const isStill = Bun.deepEquals([path, place], lastPlace);

    lastPlace = [path, place];

    if (!isStill) {
      throw new Error(`${path} still moves`);
    }

    return `${session}/element/${id}`;
  };

  return {
    readText: async () => {
      const answer = await sendToDriver('POST', `${session}/execute/sync`, {
        script: 'return document.body.innerText',
        args: [],
      });

      return textSchema.parse(answer).value;
    },
    countElements: async (path) => {
      const found = await sendToDriver('POST', `${session}/elements`, {
        using: 'xpath',
        value: path,
      });

      return listSchema.parse(found).value.length;
    },
    click: async (path) => {
      const element = await readStill(path);

      return sendToDriver('POST', `${element}/click`, {});
    },
    type: async (path, text) => {
      const element = await readStill(path);

      return sendToDriver('POST', `${element}/value`, { text });
    },
    readPicture: async () => {
      const answer = await sendToDriver('GET', `${session}/screenshot`);

      return Buffer.from(pictureSchema.parse(answer).value, 'base64');
    },
    close: () => sendToDriver('DELETE', session),
    stop: () => {
      driver.kill();

      return driver.exited;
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
