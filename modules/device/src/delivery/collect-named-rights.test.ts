import { expect, test } from 'bun:test';
import { collectNamedRights } from './collect-named-rights';

test('it sends the right to each item that the links name, and no other', () => {
  const rights = collectNamedRights(
    [
      {
        kind: 'entry',
        entry: {
          id: 'one',
          avatarID: 'a',
          historyID: 'a',
          previousID: 'a',
          version: 1,
          kind: 'wear',
          role: 'other',
          body: null,
          facts: [{ id: 'wear:sword', hash: 'hash' }],
          playedMs: 0,
          result: 'ok',
          deviceAtMs: 10,
          stated: { core: null, puts: [], pay: null },
        },
      },
    ],
    [
      { rightID: 'first', itemID: 'sword', state: 'retired', lastPosition: 1 },
      { rightID: 'second', itemID: 'vest', state: 'ready', lastPosition: null },
    ],
  );

  expect(rights).toStrictEqual([{ itemID: 'sword', rightID: 'first' }]);
});
