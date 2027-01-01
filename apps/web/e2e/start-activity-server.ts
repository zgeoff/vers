import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export async function startActivityServer() {
  const entry = new URL('../../../testing/foundation/src/bin/serve-activity.ts', import.meta.url);

  const server = spawn('bun', ['--no-env-file', fileURLToPath(entry)], {
    cwd: new URL('../../../', import.meta.url),
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  const exited = once(server, 'exit');

  const event: unknown = await Promise.race([
    once(createInterface({ input: server.stdout }), 'line'),
    exited.then(() => {
      throw new Error('Activity harness stopped');
    }),
  ]);

  const [url] = z.tuple([z.string()]).parse(event);

  const stop = async () => {
    server.stdin.end();

    await exited;
  };

  return { url, stop };
}
