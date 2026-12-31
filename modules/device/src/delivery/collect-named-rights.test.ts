import { expect, test } from 'bun:test';
import { collectNamedRights } from './collect-named-rights';

// one item that was prepared again and again, and put on after each time
function setupTest() {
  const names = Array.from({ length: 101 }, (_, index) => String(index));

  const links = names.map((name) => ({
    kind: 'entry' as const,
    entry: {
      id: name,
      avatarID: 'a',
      historyID: 'a',
      previousID: 'a',
      version: 1,
      kind: 'wear',
      role: 'other' as const,
      body: null,
      facts: [{ id: 'wear:sword', hash: name }],
      playedMs: 0,
      result: 'ok',
      deviceAtMs: 10,
      stated: { core: null, puts: [], pay: null },
    },
  }));

  const rights = names.map((name) => ({
    rightID: `right-${name}`,
    itemID: 'sword',
    state: 'returned' as const,
    hash: name,
    lastPosition: 1,
  }));

  return { links, rights };
}

test('it sends the preparation that a link names, and no other of the same item', () => {
  const ctx = setupTest();
  const rights = collectNamedRights(ctx.links.slice(1, 2), ctx.rights);

  expect(rights).toStrictEqual([{ itemID: 'sword', rightID: 'right-1' }]);
});

test('it keeps what the first links need when more than 100 rights are named', () => {
  const ctx = setupTest();
  const rights = collectNamedRights(ctx.links, ctx.rights);

  expect(rights.map((right) => right.rightID)).toStrictEqual(
    ctx.rights.slice(0, 100).map((right) => right.rightID),
  );
});
