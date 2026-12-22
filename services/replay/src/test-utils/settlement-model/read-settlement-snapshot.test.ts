import { expect, test } from 'bun:test';
import { createTestDB, seedAvatarGrant, seedAvatarItem } from '@vers/service-test-utils/bun';
import { seedActivity } from '../seed-activity';
import { seedAvatar } from '../seed-avatar';
import { seedChain } from '../seed-chain';
import { readSettlementSnapshot } from './read-settlement-snapshot';

test("it reads the avatar's activities, chains, XP, first clears and item coordinates", async () => {
  await using ctx = await createTestDB();

  const avatar = await seedAvatar(ctx, { xp: 18 });

  const chain = await seedChain(ctx, {
    appendedChainIndex: 6,
    avatarId: avatar.id,
    scopeId: '1_0',
    verifiedChainIndex: 3,
  });

  await seedActivity(ctx, {
    appendedHead: 6,
    avatarId: chain.avatarId,
    id: 'act_read',
    scopeId: '1_0',
    settledXp: 18,
    status: 'stopped',
    verifiedHead: 3,
    writerSessionId: 'device-a',
  });

  await seedAvatarGrant(ctx, { avatarId: chain.avatarId, key: '1_0', kind: 'first_clear' });

  await seedAvatarItem(ctx, {
    affixes: [],
    avatarId: chain.avatarId,
    baseId: 'sword',
    chainIndex: 2,
    contentVersion: '2',
    keyVersion: 1,
    ordinal: 0,
    rarityId: 'common',
    scopeId: '1_0',
    scopeType: 'world_map_node',
  });

  await expect(readSettlementSnapshot(ctx.db, chain.avatarId)).resolves.toStrictEqual({
    activities: [
      {
        appendedHead: 6,
        id: 'act_read',
        settledXP: 18,
        status: 'stopped',
        verifiedHead: 3,
        writer: 'device-a',
      },
    ],
    avatarXP: 18,
    chains: [{ appendedChainIndex: 6, scopeID: '1_0', verifiedChainIndex: 3 }],
    grants: ['1_0'],
    items: ['1_0:2:0'],
  });
});
