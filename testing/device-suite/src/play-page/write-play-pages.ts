import { join } from 'node:path';

// Builds two versions of the game's page as the web image does, into the folder's `own` and `newer`.
// It needs the generated styles. Vite refuses a build while another one runs, so they take turns.
export async function writePlayPages(folder: string): Promise<void> {
  await writePage(join(folder, 'own/play'), {});

  // it goes into the page's script, whose name then changes
  await writePage(join(folder, 'newer/play'), { VITE_SENTRY_DSN: 'https://key@errors.test/1' });
}

type Settings = Readonly<Record<string, string>>;

async function writePage(outDir: string, settings: Settings) {
  await runBuild('play.vite.config.ts', outDir, settings);

  // it lists the files that the first one wrote
  await runBuild('play-copy.vite.config.ts', outDir, settings);
}

const WEB = join(import.meta.dir, '../../../../apps/web');

async function runBuild(config: string, outDir: string, settings: Settings) {
  const build = Bun.spawn(
    [process.execPath, 'x', 'vite', 'build', '-c', config, '--outDir', outDir],
    {
      cwd: WEB,

      // vite builds a developer's page under the test runner's own NODE_ENV
      env: { ...process.env, ...settings, NODE_ENV: 'production' },
      stdout: 'ignore',
      stderr: 'pipe',
    },
  );

  const [output, exitCode] = await Promise.all([new Response(build.stderr).text(), build.exited]);

  if (exitCode !== 0) {
    throw new Error(`The build of the page failed: ${output}`);
  }
}
