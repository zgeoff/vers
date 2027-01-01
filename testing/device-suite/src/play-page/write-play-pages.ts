import { join } from 'node:path';
import { writePlayPage } from './write-play-page';

// Builds two versions of the game's page, into the folder's `own` and `newer`. Vite refuses a build
// while another one runs, so they take turns.
export async function writePlayPages(folder: string): Promise<void> {
  await writePlayPage(join(folder, 'own/play'), {});

  // it goes into the page's script, whose name then changes
  await writePlayPage(join(folder, 'newer/play'), {
    VITE_SENTRY_DSN: 'https://key@errors.test/1',
  });
}
