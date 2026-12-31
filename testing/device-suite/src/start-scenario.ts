import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, firefox, webkit } from '@playwright/test';
import { openBrowserHome } from './homes/open-browser-home';
import { openProgramHome } from './homes/open-program-home';
import { runBuild } from './run-build';
import { startSuiteWorld } from './start-suite-world';

// where the device runs: `program`, or a browser and its kind of worker, such as `firefox-tab`
const host = process.env['DEVICE_HOST'] ?? 'program';
const [name = '', kind = 'program'] = host.split('-');

// built and launched as the file loads, so no test's time counts it
const folder = mkdtempSync(join(tmpdir(), 'vers-device-suite-'));

const built = await runBuild(folder, kind);

const type = { chromium, firefox, webkit }[name];
const browser = kind === 'program' ? null : await launchBrowser();

export async function startScenario() {
  const world = await startSuiteWorld(built);

  const openHome = () =>
    browser
      ? openBrowserHome({
          browser,
          kind: kind === 'shared' ? 'shared' : 'tab',
          url: world.url,
          waitForHeld: world.waitForHeld,
        })
      : Promise.resolve(openProgramHome(join(built, 'program'), world.url));

  return { world, openHome, built };
}

function launchBrowser() {
  if (!type) {
    throw new Error(`No such host: ${host}`);
  }

  return type.launch();
}
