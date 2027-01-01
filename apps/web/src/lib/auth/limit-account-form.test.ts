import { expect, test } from 'bun:test';
import { join } from 'node:path';

test('it limits every server function that changes state, except the ordinary game functions', async () => {
  const limited = /^\(\{ method: 'POST' \}\)\s*\.middleware\(\[limitAccountForm\]\)/u;
  const readOnly = "({ method: 'GET' })";
  const sourceRoot = join(import.meta.dir, '..', '..');
  const unlimited: Array<string> = [];

  for await (const path of new Bun.Glob('**/*.{ts,tsx}').scan({ cwd: sourceRoot })) {
    const source = await Bun.file(join(sourceRoot, path)).text();

    // each part after the first is what follows one use of the factory, outside the imports
    const uses = source.replaceAll(/^import [^;]+;$/gmu, '').split(/\bcreateServerFn\b/u);

    const hasUnlimitedUse = uses
      .slice(1)
      .some((following) => !limited.test(following) && !following.startsWith(readOnly));

    if (hasUnlimitedUse && !/\.test\.tsx?$/u.test(path)) {
      unlimited.push(path);
    }
  }

  expect(unlimited).toIncludeSameMembers([
    'lib/product-events/send-product-event.ts',
    'routes/-account/sign-out.ts',
    'routes/-avatar-create/avatar-create.ts',
    'routes/-avatars/avatar-select.ts',

    // only reads, and sends a POST to keep the reset token out of the address
    'routes/reset-password.tsx',
  ]);
});
