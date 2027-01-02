import { basename } from 'node:path';
import { $ } from 'bun';
import { z } from 'zod';

interface AppProcess {
  readonly id: number;
  readonly path: string;
}

// The running programs of each app in the folder.
export async function listAppProcesses(folder: string): Promise<ReadonlyArray<AppProcess>> {
  const found = process.platform === 'win32' ? await listOnWindows() : await listOnLinux();

  // Windows can write the folders above it in two ways
  return found.filter((one) => one.path.includes(basename(folder)));
}

const listSchema = z.array(z.object({ id: z.number(), path: z.string() }));

async function listOnWindows(): Promise<ReadonlyArray<AppProcess>> {
  const list = `@(Get-Process vers-* | Select-Object @{n='id';e={$_.Id}}, @{n='path';e={$_.Path}})`;
  const command = `ConvertTo-Json -Compress -InputObject ${list}`;

  const found: unknown = await $`powershell -NoProfile -Command ${command}`.json();

  return listSchema.parse(found);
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
