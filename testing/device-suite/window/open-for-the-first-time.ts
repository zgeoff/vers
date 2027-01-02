import { join } from 'node:path';
import { createAppProcesses } from './create-app-processes';
import { openWindow } from './open-window';

// Opens the app in the folder and closes it. The first web view that a new Windows opens takes 7 to
// 12 seconds, and each later one under 1.
export async function openForTheFirstTime(folder: string, window: string): Promise<void> {
  const processes = createAppProcesses(folder);
  const save = join(folder, 'save');

  const opened = await openWindow({
    app: join(folder, 'vers', window),
    env: {
      ...process.env,
      VERS_SAVE_FOLDER: save,
      XDG_DATA_HOME: save,

      // nothing answers there, and it looks for no update and reports no fault
      VERS_RELEASES_URL: 'http://127.0.0.1:1',
      VERS_SENTRY_DSN: 'http://key@127.0.0.1:1/1',
    },
  });

  await opened.waitForText(/Play completely offline/iu);
  await opened.close();
  await processes.waitUntilClosed();
  await opened.stop();
}
