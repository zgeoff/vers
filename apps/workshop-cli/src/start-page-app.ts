import { resolve } from 'node:path';
import { bindToParent } from '@vers/scripts/bind-to-parent';

interface PageOptions {
  readonly isLive: boolean;
}

// The page is an app of its own, so it runs as a program of its own, in this terminal.
export function startPageApp(options: PageOptions): { readonly exited: Promise<number> } {
  const folder = process.env['WORKSHOP_FOLDER'];
  const command = ['run', '--cwd', resolve(import.meta.dir, '../../workshop-web'), 'start'];

  const page = Bun.spawn([process.execPath, ...command, ...(options.isLive ? ['--live'] : [])], {
    // the page starts in its own folder, where a relative path would name another place
    env: { ...process.env, ...(folder !== undefined && { WORKSHOP_FOLDER: resolve(folder) }) },
    stdio: ['inherit', 'inherit', 'inherit'],
  });

  bindToParent(page);

  return page;
}
