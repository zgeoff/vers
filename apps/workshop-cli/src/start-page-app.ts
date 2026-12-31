import { resolve } from 'node:path';

// The page is an app of its own, so it runs as a program of its own, in this terminal.
export function startPageApp(): { readonly exited: Promise<number> } {
  return Bun.spawn(
    [process.execPath, 'run', '--cwd', resolve(import.meta.dir, '../../workshop-web'), 'start'],
    { stdio: ['inherit', 'inherit', 'inherit'] },
  );
}
