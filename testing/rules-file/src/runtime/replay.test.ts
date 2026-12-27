import { expect, test } from 'bun:test';
import { createChainPlayer } from '@vers/replay';
import { buildChains, playChains as record } from '@vers/rules/fixtures';
import { readRules } from '../read-rules';
import { runRulesBuild } from '../run-rules-build';

test('it plays the supplied chains through the replay module and identifies the first difference', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const chains = record(rules, buildChains()).chains;
  const playChains = createChainPlayer(readRules);

  await expect(playChains(file, chains)).resolves.toStrictEqual({ kind: 'match' });

  const changed: typeof chains = chains.map((chain) =>
    chain.input.name === 'starter' ? { ...chain, result: [{ refused: 'malformed' }] } : chain,
  );

  await expect(playChains(file, changed)).resolves.toStrictEqual({
    kind: 'differs',
    chain: 'starter',
  });

  await expect(playChains({ ...file, source: `${file.source} ` }, chains)).resolves.toStrictEqual({
    kind: 'stopped',
  });

  const source = 'export const nothing=1;';

  await expect(
    playChains(
      { source, hash: new Bun.CryptoHasher('sha256').update(source).digest('hex') },
      chains,
    ),
  ).resolves.toStrictEqual({ kind: 'stopped' });
});

test('it stops before the replay importer sees changed bytes', async () => {
  const file = await runRulesBuild();

  const calls: Array<string> = [];

  const playChains = createChainPlayer((source) => {
    calls.push(source);

    return readRules(source);
  });

  await expect(playChains({ ...file, source: `${file.source} ` }, [])).resolves.toStrictEqual({
    kind: 'stopped',
  });

  expect(calls).toHaveLength(0);
});
