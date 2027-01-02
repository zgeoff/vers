import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createFolderSettings } from '@vers/device-desktop';
import { $ } from 'bun';

const scripts = join(import.meta.dir, '../src/bin');

// Writes the app's files of an avatar that fought until it owned an item, and then ended its run. A
// test that plays no fight depends on no fight's time.
export async function writeRestedSave(folder: string): Promise<string> {
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });

  await $`bun ${join(scripts, 'write-fighting-save.ts')} ${folder} 10`.quiet();
  await $`bun ${join(scripts, 'end-saved-run.ts')} ${folder}`.quiet();

  createFolderSettings(folder).write('vers-scene', 'off');

  return folder;
}
