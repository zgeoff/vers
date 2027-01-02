import { join } from 'node:path';
import { $ } from 'bun';

const APP = join(import.meta.dir, '../../../apps/desktop');

// Builds the page that the desktop app's window shows. It needs the generated styles.
export async function writeDesktopPage(outDir: string): Promise<void> {
  await $`${process.execPath} x vite build --outDir ${outDir} --emptyOutDir`
    .cwd(APP)

    // vite builds a developer's page under a test runner's own NODE_ENV
    .env({ ...process.env, NODE_ENV: 'production' })
    .quiet();
}
