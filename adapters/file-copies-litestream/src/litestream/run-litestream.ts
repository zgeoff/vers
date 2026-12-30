import type { Litestream } from '../types';

export async function runLitestream(litestream: Litestream, args: ReadonlyArray<string>) {
  const child = Bun.spawn([litestream.binary, ...args], {
    env: litestream.env,
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  return { code, stdout, stderr };
}
