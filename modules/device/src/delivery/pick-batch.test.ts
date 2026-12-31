import { expect, test } from 'bun:test';
import { pickBatch } from './pick-batch';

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
  const links = ctx.links.slice(1, 2);
  const batch = pickBatch(links, ctx.rights);

  expect(batch).toStrictEqual({ links, rights: [{ itemID: 'sword', rightID: 'right-1' }] });
});

test('it ends before the link that names the 101st right', () => {
  const ctx = setupTest();
  const batch = pickBatch(ctx.links, ctx.rights);

  expect(batch).toStrictEqual({
    links: ctx.links.slice(0, 100),
    rights: ctx.rights.slice(0, 100).map((right) => ({
      itemID: right.itemID,
      rightID: right.rightID,
    })),
  });
});

test('it sends a right once when several links name it', () => {
  const ctx = setupTest();
  const links = [...ctx.links.slice(0, 1), ...ctx.links.slice(0, 1)];
  const batch = pickBatch(links, ctx.rights);

  expect(batch).toStrictEqual({ links, rights: [{ itemID: 'sword', rightID: 'right-0' }] });
});
