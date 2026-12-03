import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { readChainAnchors } from '../queue/read-chain-anchors';
import { seedAvatar } from '../test-utils/seed-avatar';
import { seedChain } from '../test-utils/seed-chain';
import { updateVerifiedChainAnchor } from './update-verified-chain-anchor';

async function setupTest() {
  const db = await createTestDB();

  return { db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it advances the chain row verified anchor', async () => {
  await using ctx = await setupTest();

  const avatar = await seedAvatar(ctx);

  const chain = await seedChain(ctx, {
    avatarId: avatar.id,
    verifiedChainIndex: 2,
    verifiedNextSeed: 'aa'.repeat(16),
  });

  await updateVerifiedChainAnchor(ctx.db, {
    avatarID: avatar.id,
    chainIndex: 5,
    nextSeed: 'bb'.repeat(16),
    scopeID: chain.scopeId,
    scopeType: chain.scopeType,
  });

  const updated = await readChainAnchors(ctx.db, {
    avatarID: avatar.id,
    scopeID: chain.scopeId,
    scopeType: chain.scopeType,
  });

  expect(updated).toStrictEqual({
    appendedChainIndex: chain.appendedChainIndex,
    appendedNextSeed: chain.appendedNextSeed,
    verifiedChainIndex: 5,
    verifiedNextSeed: 'bb'.repeat(16),
  });
});

test('it leaves a stale advance untouched', async () => {
  await using ctx = await setupTest();

  const avatar = await seedAvatar(ctx);

  const chain = await seedChain(ctx, {
    avatarId: avatar.id,
    verifiedChainIndex: 10,
    verifiedNextSeed: 'aa'.repeat(16),
  });

  await updateVerifiedChainAnchor(ctx.db, {
    avatarID: avatar.id,
    chainIndex: 4,
    nextSeed: 'bb'.repeat(16),
    scopeID: chain.scopeId,
    scopeType: chain.scopeType,
  });

  const updated = await readChainAnchors(ctx.db, {
    avatarID: avatar.id,
    scopeID: chain.scopeId,
    scopeType: chain.scopeType,
  });

  expect(updated).toStrictEqual({
    appendedChainIndex: chain.appendedChainIndex,
    appendedNextSeed: chain.appendedNextSeed,
    verifiedChainIndex: 10,
    verifiedNextSeed: 'aa'.repeat(16),
  });
});
