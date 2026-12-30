import { expect, test } from 'bun:test';
import { delivery, readProof } from './handle-fight';

test('it preserves a registered effect stat and refuses an unregistered item line', () => {
  const item = {
    id: 'item',
    base: 'blade',
    class: 'weapon',
    baseLines: [{ stat: 'bleeding/chance' as const, amount: 200 }],
    affixes: [],
    madeFrom: [],
  };

  const answer = {
    kind: 'proved' as const,
    state: { entryID: null, avatarID: 'a', mapSeed: 1, core: null, records: [], xp: 0, level: 1 },
    figures: [],
    drops: [{ kind: 'item' as const, item, needs: null }],
  };

  expect(readProof(answer, ['fight/life', 'bleeding/chance'])).toStrictEqual(answer);
  expect(readProof(answer, ['fight/life'])).toStrictEqual({ kind: 'unknown' });

  for (const invalidFigure of [
    { name: 'play/xp', subject: '', amount: 1 },
    { name: 'fight/kills', subject: 'wolf', amount: -1 },
  ]) {
    const result = readProof({ ...answer, figures: [invalidFigure] }, [
      'fight/life',
      'bleeding/chance',
    ]);

    expect(result.kind).toBe('differs');
  }

  const badItem = { ...item, baseLines: [{ stat: 'unknown/stat', amount: 200 }] };
  const invalid = { ...answer, drops: [{ kind: 'item', item: badItem, needs: null }] };

  expect(readProof(invalid, ['fight/life', 'bleeding/chance'])).toStrictEqual({ kind: 'unknown' });
});

test('it bounds requests but leaves stage duration to prefix landing', () => {
  const id = '0'.repeat(64);

  const link = {
    kind: 'step',
    step: { id, previousID: id, openEntryID: id, result: id, atMs: 7_200_001 },
  };

  const input = {
    avatarID: 'a',
    deviceID: 'd',
    historyID: 'h',
    links: [link],
    afterID: null,
    plan: null,
  };

  expect(delivery.safeParse(input).success).toBe(true);

  expect(
    delivery.safeParse({
      ...input,
      links: Array.from({ length: 501 }, () => ({ ...link, step: { ...link.step, atMs: 1 } })),
    }).success,
  ).toBe(false);

  expect(delivery.safeParse({ ...input, links: [], deviceID: 'é'.repeat(131_072) }).success).toBe(
    false,
  );
});
