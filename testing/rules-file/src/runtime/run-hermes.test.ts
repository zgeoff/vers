import { expect, test } from 'bun:test';
import { runHermes } from './run-hermes';

test.each(['hermes-013', 'hermes-v1'] as const)(
  'it refuses a missing %s runtime before replay',
  async (engine) => {
    await expect(runHermes(engine, undefined, 'rules.js', 'fixtures.js')).rejects.toThrow(
      'runtime required',
    );
  },
);

test('it refuses an unrelated old CLI before trying to execute it', async () => {
  await expect(
    runHermes('hermes-013', import.meta.path, 'rules.js', 'fixtures.js'),
  ).rejects.toThrow('executable checksum');
});
