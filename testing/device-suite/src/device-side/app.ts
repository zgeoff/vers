import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { startDesktop } from '@vers/desktop/start-desktop';
import { StorageError } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';

// The app's own program, which says that the disk is full once a test has put a file beside its save,
// and which opens nothing else on the computer that runs the test.
const [folder = '', downloads = ''] = process.argv.slice(2);
const fullDisk = join(folder, 'disk-is-full');

await startDesktop({
  site: process.env['SUITE_ORIGIN'] ?? '',
  releases: '',
  errorReports: '',
  folder,
  downloads,
  openEngine: (path) => {
    const engine = openBunEngine(path);

    return {
      close: engine.close,
      all: (sql, values) => {
        if (sql.startsWith('INSERT OR REPLACE INTO device_rows') && existsSync(fullDisk)) {
          throw new StorageError('The disk is full');
        }

        return engine.all(sql, values);
      },
    };
  },
  startCommand: () => {},
});

process.exit(0);
