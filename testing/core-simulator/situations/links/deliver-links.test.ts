import { expect, test } from 'bun:test';
import { buildEntry, buildStep } from '@vers/chain';
import type { ChainLink } from '@vers/play/contract';
import { withDevice } from '../../with-device';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { deliverLinks } from './deliver-links';
import { pickEntry } from './pick-entry';
import { pickFirstID } from './pick-first-id';

// One fight is an opening, three steps and a close, so the second opening is link five.
test.each([
  {
    name: 'a step whose predecessor is missing',
    stored: 1,
    build: (links: ReadonlyArray<ChainLink>) => links.slice(2),
  },
  {
    name: 'two steps in the wrong order',
    stored: 1,
    build: (links: ReadonlyArray<ChainLink>) => [
      ...links.slice(2, 3),
      ...links.slice(1, 2),
      ...links.slice(3),
    ],
  },
  {
    name: 'an opening that goes back to an earlier one',
    stored: 5,
    build: (links: ReadonlyArray<ChainLink>) => {
      const previousID = pickEntry(links, 0).id;
      const entry = buildEntry({ ...pickEntry(links, 5), previousID });

      return [{ kind: 'entry' as const, entry }];
    },
  },
  {
    name: 'an opening that comes after its own close',
    stored: 5,
    build: (links: ReadonlyArray<ChainLink>) => {
      const previousID = pickEntry(links, 9).id;
      const entry = buildEntry({ ...pickEntry(links, 5), previousID });

      return [{ kind: 'entry' as const, entry }];
    },
  },
  {
    name: 'a close with no fight open',
    stored: 5,
    build: (links: ReadonlyArray<ChainLink>) => {
      const close = pickEntry(links, 4);
      const entry = buildEntry({ ...close, previousID: close.id });

      return [{ kind: 'entry' as const, entry }];
    },
  },
  {
    name: 'a step after the close',
    stored: 5,
    build: (links: ReadonlyArray<ChainLink>) => {
      const openEntryID = pickEntry(links, 0).id;
      const previousID = pickEntry(links, 4).id;
      const step = buildStep({ openEntryID, previousID, atMs: 2501, result: 'a'.repeat(64) });

      return [{ kind: 'step' as const, step }];
    },
  },
])('it refuses $name, and still pays the honest play', async (row) => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    await deliverLinks(world, links.slice(0, row.stored));

    const before = await world.read();

    const sent = row.build(links);

    const refused = await deliverLinks(world, sent, before.lastStoredID);
    const rest = await deliverLinks(world, links.slice(row.stored), refused.lastStoredID);
    const paid = await waitForPay(world, 2);

    expect(refused).toStrictEqual({
      lastStoredID: before.lastStoredID,
      planNumber: 0,
      news: expect.any(Object),
      outcome: { kind: 'never', reason: 'malformed', fromID: pickFirstID(sent) },
    });

    expect(rest.outcome).toStrictEqual({ kind: 'landed' });

    expect(paid.map((fight) => fight.entryID)).toStrictEqual(
      [4, 9].map((place) => pickEntry(links, place).id),
    );
  });
});
