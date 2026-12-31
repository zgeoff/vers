import { join } from 'node:path';

const source = join(import.meta.dir, 'device-side');

// Compiles the program as the desktop app does, or bundles the page and its worker.
export async function runBuild(folder: string, kind: string): Promise<string> {
  const result =
    kind === 'program'
      ? await Bun.build({
          entrypoints: [join(source, 'program.ts')],
          compile: { outfile: join(folder, 'program') },
        })
      : await Bun.build({
          entrypoints: [join(source, 'browser/page.ts'), join(source, 'browser/device-worker.ts')],
          outdir: folder,
          naming: '[name].[ext]',
          target: 'browser',
        });

  if (!result.success) {
    throw new AggregateError(result.logs, 'The build of the device failed');
  }

  return folder;
}
