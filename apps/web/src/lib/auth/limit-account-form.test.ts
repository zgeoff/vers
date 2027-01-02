import { expect, test } from 'bun:test';
import { join } from 'node:path';

test('it limits every server function that changes state, except logging out', async () => {
  const limited = /^\(\{ method: 'POST' \}\)\s*\.middleware\(\[limitAccountForm\]\)/u;
  const readOnly = "({ method: 'GET' })";
  const sourceRoot = join(import.meta.dir, '..', '..');

  const paths = await Array.fromAsync(
    new Bun.Glob('**/!(*.test).{ts,tsx}').scan({ cwd: sourceRoot }),
  );

  const files = await Promise.all(
    paths.map(async (path) => ({ path, source: await Bun.file(join(sourceRoot, path)).text() })),
  );

  const unlimited = files.filter((file) =>
    file.source
      .replaceAll(/^import [^;]+;$/gmu, '')
      .split(/\bcreateServerFn\b/u)

      // each part after the first is what follows one use of the factory, outside the imports
      .slice(1)
      .some((following) => !limited.test(following) && !following.startsWith(readOnly)),
  );

  expect(unlimited.map((file) => file.path)).toIncludeSameMembers([
    'routes/-account/sign-out.ts',

    // only reads, and sends a POST to keep the reset token out of the address
    'routes/reset-password.tsx',
  ]);
});
