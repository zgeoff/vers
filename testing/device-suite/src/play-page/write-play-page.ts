import { join } from 'node:path';

type Settings = Readonly<Record<string, string>>;

// Builds the game's page as the web image does, into the folder. It needs the generated styles.
export async function writePlayPage(folder: string, settings: Settings = {}): Promise<void> {
  const outDir = join(folder, 'play');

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
