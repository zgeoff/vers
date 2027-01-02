import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import { createGuildCalls } from './create-guild-calls';
import type { Player, Row } from './types';

// Ada, Bo and Cy are avatars with no guild. The game knows an avatar by every name but `Nobody`.
function setupTest() {
  const stored = new Map<string, Row>();

  // what happens while the game looks a name up
  const meanwhile: Array<() => unknown> = [];

  const calls = createGuildCalls({
    ledger: { submit: unbuilt, readItems: unbuilt, listHolds: unbuilt, readHold: unbuilt },
    clock: { now: () => 1000 },
    readItemContent: unbuilt,
    readAvatarID: (name) => {
      meanwhile.shift()?.();

      if (name === 'Nobody') {
        return Promise.resolve({ kind: 'not-found' });
      }

      return Promise.resolve({ kind: 'found', avatarID: name.toLowerCase() });
    },
  });

  const createPlayer = (avatarID: string): Player => ({
    avatarID,
    readCompletion: unbuilt,
    goods: { readAccount: unbuilt, listGear: unbuilt },
    rows: { read: unbuilt, list: unbuilt, update: unbuilt, updateAll: unbuilt },
    shared: {
      read: (id) => stored.get(id) ?? null,
      list: (afterID) =>
        [...stored]
          .filter(([id]) => afterID === null || id > afterID)
          .map(([id, row]) => ({ id, row })),
      update: (id, change) => {
        const next = change(stored.get(id) ?? null);

        if (next) {
          stored.set(id, next);
        } else {
          stored.delete(id);
        }
      },
      updateAll: unbuilt,
    },
  });

  const ada = createPlayer('ada');

  // the guild that Ada makes
  const guildID = 'ada/1000';

  return {
    calls,
    meanwhile,
    ada,
    bo: createPlayer('bo'),
    cy: createPlayer('cy'),
    guildID,
    join: async (avatarID: string) => {
      await calls.invite(ada, { guildID, name: avatarID });

      return calls.accept(createPlayer(avatarID), { guildID });
    },
  };
}

test('it makes a guild that its maker leads', () => {
  const ctx = setupTest();
  const answer = ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  expect({ answer, read: ctx.calls.readGuild(ctx.ada) }).toStrictEqual({
    answer: { kind: 'done' },
    read: {
      guild: {
        guildID: 'ada/1000',
        name: 'Iron Wolves',
        leaderID: 'ada',
        memberIDs: ['ada'],
        invitedIDs: [],
      },
      invitations: [],
    },
  });
});

test('it makes no second guild for an avatar that is in one', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  expect(ctx.calls.create(ctx.bo, { name: 'Ash' })).toStrictEqual({ kind: 'in-a-guild' });
});

test('it shows an invitation to the avatar with that name, and to nobody else', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  const answer = await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Bo' });

  expect({
    answer,
    invited: ctx.calls.readGuild(ctx.bo),
    other: ctx.calls.readGuild(ctx.cy),
  }).toStrictEqual({
    answer: { kind: 'done' },
    invited: {
      guild: null,
      invitations: [{ guildID: 'ada/1000', name: 'Iron Wolves', leaderID: 'ada' }],
    },
    other: { guild: null, invitations: [] },
  });
});

test('it adds an avatar that accepts, and its invitation is gone', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Bo' });

  const answer = ctx.calls.accept(ctx.bo, { guildID: ctx.guildID });

  expect({ answer, read: ctx.calls.readGuild(ctx.bo) }).toStrictEqual({
    answer: { kind: 'done' },
    read: {
      guild: {
        guildID: 'ada/1000',
        name: 'Iron Wolves',
        leaderID: 'ada',
        memberIDs: ['ada', 'bo'],
        invitedIDs: [],
      },
      invitations: [],
    },
  });
});

test('it joins once when an avatar accepts twice', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  const again = ctx.calls.accept(ctx.bo, { guildID: ctx.guildID });

  expect([again, ctx.calls.readGuild(ctx.ada).guild?.memberIDs]).toStrictEqual([
    { kind: 'done' },
    ['ada', 'bo'],
  ]);
});

test('it lets nobody in without an invitation', () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  expect(ctx.calls.accept(ctx.bo, { guildID: ctx.guildID })).toStrictEqual({ kind: 'gone' });
});

test('it keeps an avatar out of a second guild, and the invitation waits', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });
  ctx.calls.create(ctx.bo, { name: 'Ash' });

  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Bo' });

  const answer = ctx.calls.accept(ctx.bo, { guildID: ctx.guildID });

  expect([answer, ctx.calls.readGuild(ctx.bo).invitations]).toStrictEqual([
    { kind: 'in-a-guild' },
    [{ guildID: 'ada/1000', name: 'Iron Wolves', leaderID: 'ada' }],
  ]);
});

test('it takes no more than 20 members', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await Promise.all(Array.from({ length: 19 }, (_, index) => ctx.join(`member-${index}`)));

  const answer = await ctx.join('bo');

  expect(answer).toStrictEqual({ kind: 'full' });
});

test('it drops the oldest invitation for the twenty-first', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  const names = Array.from({ length: 20 }, (_, index) => `avatar-${index}`);

  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Bo' });
  await Promise.all(names.map((name) => ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name })));

  expect(ctx.calls.readGuild(ctx.ada).guild?.invitedIDs).toStrictEqual(names);
});

test('it drops an invitation that the avatar declines', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Bo' });

  const answer = ctx.calls.decline(ctx.bo, { guildID: ctx.guildID });

  expect([answer, ctx.calls.readGuild(ctx.bo)]).toStrictEqual([
    { kind: 'done' },
    { guild: null, invitations: [] },
  ]);
});

test.each([
  { title: 'an unknown name', by: 'ada', name: 'Nobody', kind: 'no-such-avatar' },
  { title: 'a member', by: 'ada', name: 'Bo', kind: 'already-in' },
  { title: 'anyone, when a member asks', by: 'bo', name: 'Cy', kind: 'not-leader' },
] as const)('it refuses to invite $title', async (row) => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  const answer = await ctx.calls.invite(ctx[row.by], { guildID: ctx.guildID, name: row.name });

  expect(answer).toStrictEqual({ kind: row.kind });
});

test('it refuses an invitation from a leader who hands over while the game looks', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  ctx.meanwhile.push(() => ctx.calls.handOver(ctx.ada, { guildID: ctx.guildID, avatarID: 'bo' }));

  const answer = await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Cy' });

  expect(answer).toStrictEqual({ kind: 'not-leader' });
});

test('it keeps a member who joins while the game looks a name up', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Bo' });

  ctx.meanwhile.push(() => ctx.calls.accept(ctx.bo, { guildID: ctx.guildID }));

  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Cy' });

  expect(ctx.calls.readGuild(ctx.ada).guild).toMatchObject({
    memberIDs: ['ada', 'bo'],
    invitedIDs: ['cy'],
  });
});

test('it hands the lead to a member, and the same call again changes nothing', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  const handed = ctx.calls.handOver(ctx.ada, { guildID: ctx.guildID, avatarID: 'bo' });
  const again = ctx.calls.handOver(ctx.ada, { guildID: ctx.guildID, avatarID: 'bo' });

  expect([handed, again, ctx.calls.readGuild(ctx.bo).guild?.leaderID]).toStrictEqual([
    { kind: 'done' },
    { kind: 'done' },
    'bo',
  ]);
});

test.each([
  { title: 'by a member', by: 'bo', kind: 'not-leader' },
  { title: 'to an outsider', by: 'ada', kind: 'not-member' },
] as const)('it refuses to hand over the lead $title', async (row) => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  const answer = ctx.calls.handOver(ctx[row.by], { guildID: ctx.guildID, avatarID: 'cy' });

  expect(answer).toStrictEqual({ kind: row.kind });
});

test('it keeps the leader in until the lead is handed over', () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  expect(ctx.calls.leave(ctx.ada, { guildID: ctx.guildID })).toStrictEqual({ kind: 'leads' });
});

test('it lets the old leader leave, and make another guild', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  ctx.calls.handOver(ctx.ada, { guildID: ctx.guildID, avatarID: 'bo' });

  const answer = ctx.calls.leave(ctx.ada, { guildID: ctx.guildID });

  expect([
    answer,
    ctx.calls.readGuild(ctx.ada),
    ctx.calls.readGuild(ctx.bo).guild?.memberIDs,
  ]).toStrictEqual([{ kind: 'done' }, { guild: null, invitations: [] }, ['bo']]);
});

test('it leaves only the guild that the page showed', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  ctx.calls.leave(ctx.bo, { guildID: 'an-old-guild' });

  expect(ctx.calls.readGuild(ctx.bo).guild?.memberIDs).toStrictEqual(['ada', 'bo']);
});

test('it ends the guild for everybody when its leader disbands it', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');
  await ctx.calls.invite(ctx.ada, { guildID: ctx.guildID, name: 'Cy' });

  const answer = ctx.calls.disband(ctx.ada, { guildID: ctx.guildID });

  expect([answer, ctx.calls.readGuild(ctx.bo), ctx.calls.readGuild(ctx.cy)]).toStrictEqual([
    { kind: 'done' },
    { guild: null, invitations: [] },
    { guild: null, invitations: [] },
  ]);
});

test('it lets no member disband the guild', async () => {
  const ctx = setupTest();

  ctx.calls.create(ctx.ada, { name: 'Iron Wolves' });

  await ctx.join('bo');

  const answer = ctx.calls.disband(ctx.bo, { guildID: ctx.guildID });

  expect(answer).toStrictEqual({ kind: 'not-leader' });
});
