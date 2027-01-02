import { openBunEngine } from '@vers/sqlite-bun';
import { flushErrorReports } from '@vers/telemetry-otel/app';
import { startDesktop } from './start-desktop';

// the window passes the folder of the app's files and the player's downloads, and reads what this
// program writes as messages
const [folder, downloads] = process.argv.slice(2);

if (folder === undefined || downloads === undefined) {
  throw new Error("Pass the folder of the app's files, then the downloads folder");
}

await startDesktop({
  // a check of the app can name another site, and releases of its own
  site: process.env['VERS_SITE_URL'] ?? 'https://versidle.com',
  releases: process.env['VERS_RELEASES_URL'] ?? 'https://github.com/zgeoff/vers/releases',

  // where the site's own page sends its faults, with the key that it shows to everyone
  errorReports:
    process.env['VERS_SENTRY_DSN'] ??
    'https://929f735fcaf5436db8d0910fd1c0d71d@vers-bugsink.fly.dev/1',
  folder,
  downloads,
  openEngine: openBunEngine,
  startCommand: (command) => {
    Bun.spawn([...command], { stdio: ['ignore', 'ignore', 'ignore'] }).unref();
  },
});

await flushErrorReports();

// a call that is still open would keep the program alive after its window
process.exit(0);
