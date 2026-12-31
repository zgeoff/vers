import { resolve } from 'node:path';

// The page is an app of its own, so it runs as a program of its own, in this terminal.
export function startPageApp(): { readonly exited: Promise<number> } {
  const folder = process.env['WORKSHOP_FOLDER'];

  return Bun.spawn(
    [process.execPath, 'run', '--cwd', resolve(import.meta.dir, '../../workshop-web'), 'start'],
    {
      // the page starts in its own folder, where a relative path would name another place
      env: { ...process.env, ...(folder !== undefined && { WORKSHOP_FOLDER: resolve(folder) }) },
      stdio: ['inherit', 'inherit', 'inherit'],
    },
  );
}
