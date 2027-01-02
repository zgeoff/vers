import { readFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { $ } from 'bun';

const PACKED = join(import.meta.dir, '../../../apps/desktop/src-tauri/target/packed');

// Unpacks the app that a release would hold for this system, as a player does.
export async function unpackApp(folder: string) {
  const isWindows = process.platform === 'win32';
  const name = isWindows ? 'vers-windows.zip' : 'vers-linux.tar.gz';
  const archive = join(PACKED, name);

  // Git brings a tar of its own to Windows, which reads no zip
  const tar = isWindows ? String.raw`C:\Windows\System32\tar.exe` : 'tar';

  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  await $`${tar} -xf ${archive} -C ${folder}`;

  return {
    archive,
    folder: join(folder, 'vers'),
    build: Number(readFileSync(join(folder, 'vers/build.txt'), 'utf8')),
    window: isWindows ? 'vers-desktop.exe' : 'vers-desktop',
  };
}
