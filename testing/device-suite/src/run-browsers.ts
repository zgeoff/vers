// Runs the suite in each browser, with one worker for all pages and with one for each page. The
// browsers run side by side, and the two kinds of one browser in turn.
const LIMIT_MS = 30_000;

async function runHost(host: string) {
  const child = Bun.spawn(['bun', 'test', '--timeout', String(LIMIT_MS), './e2e'], {
    env: { ...process.env, DEVICE_HOST: host },
    stdout: 'ignore',
    stderr: 'pipe',
  });

  const [output, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited]);

  console.log(`\n${host}\n${output}`);

  return exitCode === 0 ? [] : [host];
}

async function runBrowser(name: string) {
  const shared = await runHost(`${name}-shared`);
  const tab = await runHost(`${name}-tab`);

  return [...shared, ...tab];
}

const names = process.argv.length > 2 ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit'];

const failed = await Promise.all(names.map((name) => runBrowser(name)));

if (failed.flat().length > 0) {
  console.error(`The suite failed in ${failed.flat().join(', ')}`);

  process.exitCode = 1;
}
