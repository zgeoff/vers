import { join } from 'node:path';
import { z } from 'zod';
import { blast } from './blast.ts';
import { createWorld, replay } from './create-world.ts';
import { serve } from './src/serve.ts';
import type { Step } from './src/steps/step-schema.ts';
import { writeSaved } from './src/write-saved.ts';
import { writeSteps } from './src/write-steps.ts';

const blastFolder = z.string().min(1).parse(process.env['VERS_BLAST_FOLDER']);

const kind = z
  .enum(['offline', 'online'])
  .default('online')
  .parse(process.env['VERS_VERIFY_WORLD']);

if (kind === 'offline') {
  // the local game starts on a file that git doesn't keep, and this writes it from the working copy
  const codegen = Bun.spawnSync([process.execPath, 'run', 'codegen'], {
    cwd: join(import.meta.dir, '../../modules/local-game'),
    stdout: 'ignore',
    stderr: 'inherit',
  });

  if (!codegen.success) {
    throw new Error('The codegen of the local game failed');
  }
}

const world = await createWorld({ kind, seed: 1 });

const server = serve({
  ...world,
  write: (name: string, steps: ReadonlyArray<Step>) =>
    writeSteps(
      { kind, seed: world.seed, steps },
      (candidate) => replay({ kind, seed: world.seed, steps: candidate }),
      (file, slow) => writeSaved(import.meta.dir, name, file, slow),
    ),
  blast(input) {
    const folder = join(blastFolder, String(Date.now()));

    return blast(input, folder);
  },
});

await new Promise<void>((resolve) => {
  const shutdown = () => {
    resolve();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  console.log(JSON.stringify({ event: 'listening', port: server.port }));
});

await server.stop(true);
await world.stop();
