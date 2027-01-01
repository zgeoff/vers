import { expect, test } from 'bun:test';
import { buildDelivery } from './build-delivery';

test('it sends 500 links and leaves the next one, though the bytes would fit', () => {
  const links = Array.from({ length: 501 }, (_, atMs) => ({
    kind: 'step' as const,
    step: { atMs, id: String(atMs), previousID: 'a', openEntryID: 'a', result: 'a' },
  }));

  const input = {
    links,
    avatarID: 'a',
    deviceID: 'd',
    historyID: 'h',
    afterID: null,
    plan: null,
    rights: [],
  };

  expect(buildDelivery(input)).toStrictEqual({ ...input, links: links.slice(0, 500) });
});
