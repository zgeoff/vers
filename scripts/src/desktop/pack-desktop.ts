import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { $ } from 'bun';

interface PackParts {
  // the built window and the program beside it
  readonly window: string;
  readonly program: string;
  readonly build: number;

  // takes the archive, and the files that go into it
  readonly folder: string;
}

// Packs the desktop app for this system, and answers with the path of its archive. Both files and the
// number of the build go in one folder, where each finds the others.
export async function packDesktop(parts: PackParts): Promise<string> {
  const isWindows = process.platform === 'win32';
  const extension = isWindows ? '.exe' : '';
  const app = join(parts.folder, 'vers');

  await rm(app, { recursive: true, force: true });
  await mkdir(app, { recursive: true });
  await copyFile(parts.window, join(app, `vers-desktop${extension}`));
  await copyFile(parts.program, join(app, `vers-program${extension}`));
  await writeFile(join(app, 'build.txt'), String(parts.build));

  if (isWindows) {
    const archive = join(parts.folder, 'vers-windows.zip');

    // Git brings a tar of its own, which writes no zip
    const tar = join(process.env['SystemRoot'] ?? String.raw`C:\Windows`, 'System32/tar.exe');

    await $`${tar} -a -cf ${archive} -C ${parts.folder} vers`;

    return archive;
  }

  const archive = join(parts.folder, 'vers-linux.tar.gz');

  await $`tar -czf ${archive} -C ${parts.folder} vers`;

  return archive;
}
