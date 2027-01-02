import { expect, test } from 'bun:test';
import type { KnownAvatar } from '../../device/types';
import { joinRosters } from './join-rosters';

test('it shows both kinds in one list, and calls an avatar of the local game completely offline', () => {
  const roster = joinRosters(
    { kind: 'account', others: [{ avatarID: 'b', name: 'Egret', way: 'self-found', level: 3 }] },
    [{ avatarID: 'a', name: 'Heron', way: 'self-found', level: 2 }],
  );

  expect(roster).toStrictEqual({
    avatars: [
      { id: 'a', name: 'Heron', level: 2, way: 'self-found', isElsewhere: false },
      { id: 'b', name: 'Egret', level: 3, way: 'offline', isElsewhere: true },
    ],
    isAtCap: false,
  });
});

test('it names the same avatars the same way on a page of the local game', () => {
  const roster = joinRosters(
    { kind: 'offline', others: [{ avatarID: 'a', name: 'Heron', way: 'trade', level: 2 }] },
    [{ avatarID: 'b', name: 'Egret', way: 'self-found', level: 3 }],
  );

  expect(roster.avatars.map((avatar) => [avatar.name, avatar.way])).toStrictEqual([
    ['Egret', 'offline'],
    ['Heron', 'trade'],
  ]);
});

test.each([
  { offline: 4, isAtCap: false },
  { offline: 5, isAtCap: true },
])('it is full with five of each way, and $offline offline: $isAtCap', (row) => {
  const trade: KnownAvatar = { avatarID: 'a', name: 'Heron', way: 'trade', level: 1 };
  const selfFound: KnownAvatar = { avatarID: 'b', name: 'Egret', way: 'self-found', level: 1 };

  const own = [
    ...Array.from({ length: 5 }, () => trade),
    ...Array.from({ length: 5 }, () => selfFound),
  ];

  const roster = joinRosters(
    { kind: 'account', others: Array.from({ length: row.offline }, () => selfFound) },
    own,
  );

  expect(roster.isAtCap).toBe(row.isAtCap);
});
