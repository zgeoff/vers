import { join } from 'node:path';

const WEB = join(import.meta.dir, '../../../../apps/web');

// Builds the game's page as the web image does, into the folder. It needs the generated styles.
export async function writePlayPage(folder: string): Promise<void> {
  const outDir = join(folder, 'play');

  const build = Bun.spawn(
    [process.execPath, 'x', 'vite', 'build', '-c', 'play.vite.config.ts', '--outDir', outDir],
    {
      cwd: WEB,

      // vite builds a developer's page under the test runner's own NODE_ENV
      env: { ...process.env, NODE_ENV: 'production' },
      stdout: 'ignore',
      stderr: 'pipe',
    },
  );

  const [output, exitCode] = await Promise.all([new Response(build.stderr).text(), build.exited]);

  if (exitCode !== 0) {
    throw new Error(`The build of the page failed: ${output}`);
  }
}
