import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openBunEngine } from '@vers/sqlite-bun';
import { z } from 'zod';
import { openTrial } from './open-trial';

const values = parseArgs({
  options: {
    directory: { type: 'string' },
    mode: { type: 'string' },
    id: { type: 'string' },
  },
}).values;

const directory = z.string().min(1).parse(values.directory);
const mode = z.enum(['arm', 'recover', 'processes']).parse(values.mode);

if (mode === 'processes') {
  for (let attempt = 1; attempt <= 20; attempt++) {
    const id = crypto.randomUUID();

    const receipt = await runWriter(id);

    const recovered = readRecovery(id);

    console.log(
      JSON.stringify({ attempt, ...receipt, signal: 'SIGKILL', recovered: recovered.recovered }),
    );
  }
} else if (mode === 'arm') {
  const id = z.uuid().parse(values.id ?? crypto.randomUUID());
  const folder = join(directory, id);

  mkdirSync(folder);

  const engine = openBunEngine(join(folder, 'trial.db'));

  openTrial(engine, id).arm((receipt) => {
    console.log(JSON.stringify(receipt));
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
  });
} else {
  const id = z.uuid().parse(values.id);

  console.log(JSON.stringify(readRecovery(id)));
}

async function runWriter(id: string) {
  const child = Bun.spawn(
    [process.execPath, import.meta.path, '--mode', 'arm', '--directory', directory, '--id', id],
    {
      stdout: 'pipe',
      stderr: 'inherit',
    },
  );

  let receipt;

  try {
    const reader = child.stdout.getReader();
    let line = '';

    while (!line.includes('\n')) {
      const chunk = await reader.read();

      if (chunk.done) {
        throw new Error('Writer stopped before reaching the interrupted save');
      }

      line += new TextDecoder().decode(chunk.value);
    }

    receipt = z
      .object({
        id: z.literal(id),
        answered: z.literal(100),
        inFlight: z.literal(101),
        durationMs: z.array(z.number().nonnegative()).length(100),
      })
      .parse(JSON.parse(line));
  } finally {
    child.kill('SIGKILL');

    await child.exited;
  }

  if (child.signalCode !== 'SIGKILL') {
    throw new Error('Writer was not killed');
  }

  return receipt;
}

function readRecovery(id: string) {
  const path = join(directory, id, 'trial.db');

  statSync(path);

  const engine = openBunEngine(path);

  try {
    return openTrial(engine, id).verify();
  } finally {
    engine.close();
  }
}
