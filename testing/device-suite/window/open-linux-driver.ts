import { waitFor } from '@zgeoff/testing';
import { z } from 'zod';
import type { WindowDriver, WindowParts } from './types';

const PORT = 4545;
const textSchema = z.object({ value: z.string() });
const elementSchema = z.object({ value: z.record(z.string(), z.string()) });
const pictureSchema = z.object({ value: z.base64() });
const movesSchema = z.object({ value: z.boolean() });

// whether an animation still runs on the element or on one that holds it
const MOVES_SCRIPT = `
  for (let holder = arguments[0]; holder !== null; holder = holder.parentElement) {
    if (holder.getAnimations().some((animation) => animation.playState === 'running')) return true;
  }

  return false;
`;

// Opens the window through WebKit's own driver, which starts the app.
export async function openLinuxDriver(parts: WindowParts): Promise<WindowDriver> {
  const driver = Bun.spawn(['WebKitWebDriver', `--port=${PORT}`], {
    env: { ...parts.env, TAURI_WEBVIEW_AUTOMATION: 'true' },
    stdout: 'inherit',
    stderr: 'inherit',
  });

  const session = await openSession(parts.app).catch(async (error: unknown) => {
    // it would answer the next test on the same port
    driver.kill();

    await driver.exited;

    throw error;
  });

  // A drawer that still opens carries its buttons along. Its place alone can't tell: a slow screen
  // draws no new one for a while.
  const readStill = async (path: string) => {
    const found = await sendToDriver('POST', `${session}/element`, { using: 'xpath', value: path });

    const element = elementSchema.parse(found).value;
    const [id] = Object.values(element);

    const moves = await sendToDriver('POST', `${session}/execute/sync`, {
      script: MOVES_SCRIPT,
      args: [element],
    });

    if (movesSchema.parse(moves).value) {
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

const sessionSchema = z.object({ value: z.object({ sessionId: z.string() }) });

async function openSession(app: string): Promise<string> {
  await waitFor(() => sendToDriver('GET', '/status'));

  const opened = await sendToDriver('POST', '/session', {
    capabilities: {
      alwaysMatch: { 'webkitgtk:browserOptions': { binary: app, args: [] } },
    },
  });

  return `/session/${sessionSchema.parse(opened).value.sessionId}`;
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
