import { openBunEngine } from '@vers/sqlite-bun';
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
  folder,
  downloads,
  openEngine: openBunEngine,
  startCommand: (command) => {
    Bun.spawn([...command], { stdio: ['ignore', 'ignore', 'ignore'] }).unref();
  },
});

// a call that is still open would keep the program alive after its window
process.exit(0);
