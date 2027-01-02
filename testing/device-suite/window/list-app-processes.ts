import { basename } from 'node:path';
import { $ } from 'bun';
import { listWindowsPrograms } from './list-windows-programs';

interface AppProcess {
  readonly id: number;
  readonly path: string;
}

// The running programs of each app in the folder.
export async function listAppProcesses(folder: string): Promise<ReadonlyArray<AppProcess>> {
  const found = process.platform === 'win32' ? listWindowsPrograms() : await listOnLinux();

  // Windows can write the folders above it in two ways
  return found.filter((one) => one.path.includes(basename(folder)));
}

async function listOnLinux(): Promise<ReadonlyArray<AppProcess>> {
  const text = await $`pgrep -a vers-`.nothrow().text();

  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      // the rest is the whole command, because its path can hold a space
      const end = line.indexOf(' ');

      return { id: Number(line.slice(0, end)), path: line.slice(end + 1) };
    });
}
