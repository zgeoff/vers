import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatRunOutput } from './format-run-output';
import { writePlayPages } from './play-page/write-play-pages';

// Runs the suite in each browser, with one worker for all pages and with one for each page, and then
// the game's own page. The browsers run side by side, and the runs of one browser in turn.
const LIMIT_MS = 30_000;

// A page draws its map in software on a host with no graphics card, and the three browsers share the
// host. Its slowest test takes up to 90 seconds in Chromium on CI.
const PAGE_LIMIT_MS = 150_000;
const pages = mkdtempSync(join(tmpdir(), 'vers-play-pages-'));

await writePlayPages(pages);

async function runHost(host: string, files: ReadonlyArray<string>, limitMs: number) {
  const child = Bun.spawn(['bun', 'test', '--timeout', String(limitMs), ...files], {
    env: {
      ...process.env,
      DEVICE_HOST: host,
      PLAY_PAGES: pages,
      DEBUG: 'pw:api',

      // the report finds each test's result by its plain text
      NO_COLOR: '1',
      FORCE_COLOR: '0',
    },
    stdout: 'ignore',
    stderr: 'pipe',
  });

  const [output, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited]);

  console.log(`\n${host}\n${formatRunOutput(output)}`);

  return exitCode === 0 ? [] : [host];
}

const PAGE_FILES = [
  './e2e/journey-page.test.ts',
  './e2e/journey-copy.test.ts',
  './e2e/journey-gear.test.ts',
  './e2e/journey-fights.test.ts',
  './e2e/journey-offline.test.ts',
  './e2e/journey-save-file.test.ts',

  // each feature's own journeys, in a folder with its name
  ...new Bun.Glob('./e2e/*/*.test.ts').scanSync(),
];

const files = [...new Bun.Glob('./e2e/*.test.ts').scanSync()];
const deviceFiles = files.filter((file) => !PAGE_FILES.includes(file));

async function runBrowser(name: string) {
  const shared = await runHost(`${name}-shared`, deviceFiles, LIMIT_MS);
  const tab = await runHost(`${name}-tab`, deviceFiles, LIMIT_MS);
  const page = await runHost(name, PAGE_FILES, PAGE_LIMIT_MS);

  return [...shared, ...tab, ...page];
}

const names = process.argv.length > 2 ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit'];

const failed = await Promise.all(names.map((name) => runBrowser(name)));

rmSync(pages, { recursive: true, force: true });

if (failed.flat().length > 0) {
  console.error(`The suite failed in ${failed.flat().join(', ')}`);

  process.exitCode = 1;
}
