import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, BrowserType, LaunchOptions } from '@playwright/test';
import { parsePID } from './parse-pid';

interface OwnedBrowserOptions extends LaunchOptions {
  readonly baseURL: string;
}

// Playwright gives no process handle on a browser that keeps its profile. This launcher writes its
// own PID, then becomes the browser under that PID, with the arguments and environment it was given.
const LAUNCHER = `#!/bin/sh
set -euC
printf '%s\\n' "$$" > "$OWNED_BROWSER_PID"
set -- "$OWNED_BROWSER_EXECUTABLE" "$@"
unset OWNED_BROWSER_PID OWNED_BROWSER_EXECUTABLE
exec "$@"
`;

export function createOwnedBrowser(type: BrowserType, options: OwnedBrowserOptions) {
  const folder = mkdtempSync(join(tmpdir(), 'vers-owned-browser-'));
  const launcher = join(folder, 'launcher');
  let isInUse = false;
  let active: { readonly context: BrowserContext; readonly pid: number } | null = null;

  writeFileSync(launcher, LAUNCHER, { mode: 0o700 });

  const launch = async () => {
    const pidPath = join(folder, `pid-${randomUUID()}`);

    const context = await type.launchPersistentContext(join(folder, 'profile'), {
      ...options,
      executablePath: launcher,
      env: {
        ...(options.env ?? process.env),
        OWNED_BROWSER_PID: pidPath,
        OWNED_BROWSER_EXECUTABLE: options.executablePath ?? type.executablePath(),
      },
    });

    context.once('close', () => {
      active = null;
      isInUse = false;
    });

    try {
      active = { context, pid: readPID(pidPath) };
    } catch (error) {
      await context.close();

      throw error;
    }

    return context;
  };

  return {
    open: async () => {
      if (isInUse) {
        throw new Error('This profile already has a browser');
      }

      isInUse = true;

      try {
        return await launch();
      } catch (error) {
        isInUse = false;
        throw error;
      }
    },
    stop: async () => {
      // Once the browser ends, the system may give its PID to another process
      if (!active) {
        throw new Error('The browser has already ended');
      }

      const context = active.context;
      const closed = context.waitForEvent('close');

      process.kill(active.pid, 'SIGKILL');

      await closed;

      await context.close();
    },
    remove: async () => {
      await active?.context.close();

      rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

function readPID(path: string) {
  const pid = parsePID(readFileSync(path, 'utf8'));

  if (pid === null) {
    throw new Error('The launcher wrote no usable PID');
  }

  return pid;
}
