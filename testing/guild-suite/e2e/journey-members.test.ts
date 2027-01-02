import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '@vers/core-simulator/create-world';
import type { contract } from '@vers/guild-contract';
import { z } from 'zod';

// a world whose only feature is the guild, with two avatars in it
async function setupTest() {
  const world = await createWorld({
    seed: 31,
    registration: { names: ['guild'], removals: {} },
  });

  onTestFinished(() => world.stop());

  const sageID = world.avatarID;

  const ashID = await world.createSecondAvatar();

  const call = async (
    avatarID: string,
    name: keyof typeof contract,
    sent: Parameters<typeof world.callFeature>[2],
  ) => {
    const result = await world.callFeature('guild', name, sent, avatarID);

    return z.object({ answer: z.unknown() }).parse(result).answer;
  };

  // Sage makes a guild, and leads it
  const createGuild = async () => {
    await call(sageID, 'create', { name: 'Iron Wolves' });

    const made = await call(sageID, 'readGuild', {});

    return z.object({ guild: z.object({ guildID: z.string() }) }).parse(made).guild.guildID;
  };

  const restart = () =>
    world.run(world.parse({ kind: 'kill-service', service: 'features', afterSaves: 0 }));

  return { world, sageID, ashID, call, createGuild, restart };
}

test('it takes a second avatar in, hands it the lead and lets the first one go', async () => {
  const ctx = await setupTest();
  const guildID = await ctx.createGuild();
  const invited = await ctx.call(ctx.sageID, 'invite', { guildID, name: 'Ash' });
  const offered = await ctx.call(ctx.ashID, 'readGuild', {});

  await ctx.restart();

  const joined = await ctx.call(ctx.ashID, 'accept', { guildID });
  const led = await ctx.call(ctx.sageID, 'handOver', { guildID, avatarID: ctx.ashID });
  const left = await ctx.call(ctx.sageID, 'leave', { guildID });
  const last = await ctx.call(ctx.ashID, 'readGuild', {});
  const rules = await ctx.world.rest();

  expect(offered).toStrictEqual({
    guild: null,
    invitations: [{ guildID, name: 'Iron Wolves', leaderID: ctx.sageID }],
  });

  expect({ invited, joined, led, left }).toStrictEqual({
    invited: { kind: 'done' },
    joined: { kind: 'done' },
    led: { kind: 'done' },
    left: { kind: 'done' },
  });

  expect(last).toStrictEqual({
    guild: {
      guildID,
      name: 'Iron Wolves',
      leaderID: ctx.ashID,
      memberIDs: [ctx.ashID],
      invitedIDs: [],
    },
    invitations: [],
  });

  expect(rules).toStrictEqual([]);
});

test('it refuses an avatar that leads no guild to invite or to disband', async () => {
  const ctx = await setupTest();
  const guildID = await ctx.createGuild();
  const invited = await ctx.call(ctx.ashID, 'invite', { guildID, name: 'Ash' });
  const disbanded = await ctx.call(ctx.ashID, 'disband', { guildID });
  const after = await ctx.call(ctx.sageID, 'readGuild', {});

  expect({ invited, disbanded, after }).toStrictEqual({
    invited: { kind: 'not-leader' },
    disbanded: { kind: 'not-leader' },
    after: {
      guild: {
        guildID,
        name: 'Iron Wolves',
        leaderID: ctx.sageID,
        memberIDs: [ctx.sageID],
        invitedIDs: [],
      },
      invitations: [],
    },
  });
});
