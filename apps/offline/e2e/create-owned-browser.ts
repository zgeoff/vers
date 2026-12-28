import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, BrowserType, LaunchOptions } from '@playwright/test';
import { expect } from '@playwright/test';
import { parsePID } from './parse-pid';
import { probeProgram } from './probe-program';
import { writeLaunchers } from './write-launchers';

interface OwnedBrowserOptions extends LaunchOptions {
  readonly baseURL: string;
}

interface OwnedProcess {
  readonly pid: number;
  readonly executablePath: string;
}

export function createOwnedBrowser(type: BrowserType, options: OwnedBrowserOptions) {
  const folder = mkdtempSync(join(tmpdir(), 'vers-owned-browser-'));

  const launchers = writeLaunchers(
    type,
    options.executablePath ?? type.executablePath(),
    join(folder, 'launchers'),
  );

  // Chromium may come from CHROMIUM_PATH, which can name a script that starts another program
  const isChecked = type.name() !== 'chromium';
  let isInUse = false;
  let active: { readonly context: BrowserContext; readonly run: string } | null = null;

  const launch = async () => {
    const run = join(folder, `run-${randomUUID()}`);

    mkdirSync(run);

    const context = await type.launchPersistentContext(join(folder, 'profile'), {
      ...options,
      executablePath: launchers.executablePath,
      env: { ...(options.env ?? process.env), OWNED_BROWSER_RUN: run },
    });

    context.once('close', () => {
      active = null;
      isInUse = false;
    });

    active = { context, run };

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
      const run = active.run;

      const processes = launchers.programs.map((program): OwnedProcess => ({
        pid: readPID(join(run, program.name)),
        executablePath: program.executablePath,
      }));

      const readRunning = () =>
        processes.filter((owned) => probeProgram(owned.pid, owned.executablePath));

      if (isChecked && readRunning().length !== processes.length) {
        throw new Error("A launcher's PID isn't the browser's");
      }

      const closed = context.waitForEvent('close');

      for (const owned of processes) {
        process.kill(owned.pid, 'SIGKILL');
      }

      await closed;

      await context.close();

      if (isChecked) {
        await expect.poll(readRunning).toStrictEqual([]);
      }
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
