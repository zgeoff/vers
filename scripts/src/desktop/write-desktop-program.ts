import { join } from 'node:path';

interface ProgramChoices {
  // stands in for the app's own start file, in a test
  readonly main?: string;
  readonly outfile: string;
}

const SOURCE = join(import.meta.dir, '../../../apps/desktop/src');

// Compiles the desktop app's program, with the workers of its offline game. On Windows it opens no
// console beside the window.
export async function writeDesktopProgram(choices: ProgramChoices): Promise<void> {
  // The program looks for its workers beside its start file, so each start file is built as one of
  // that folder.
  const start = join(SOURCE, 'start.ts');
  const main = choices.main ?? join(SOURCE, 'main.ts');

  const result = await Bun.build({
    entrypoints: [
      start,
      join(SOURCE, 'start-game-worker.ts'),
      join(SOURCE, 'start-features-worker.ts'),
    ],
    files: { [start]: `import ${JSON.stringify(main)};` },
    compile: {
      outfile: choices.outfile,
      ...(process.platform === 'win32' && { windows: { hideConsole: true } }),
    },
  });

  if (!result.success) {
    throw new AggregateError(result.logs, 'The build of the program failed');
  }
}
