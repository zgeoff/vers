import { expect, test } from 'bun:test';
import { createTestKeys } from '../test-utils/create-test-keys';
import { loadPlayerKeys } from './load-player-keys';

test('it refuses one key for tokens and yeses', async () => {
  const keys = await createTestKeys();

  await expect(
    loadPlayerKeys({
      PLAYER_TOKEN_SIGNING_KEY: keys.player.privateKey,
      YES_SIGNING_KEY: keys.player.privateKey,
    }),
  ).rejects.toThrow('a key of its own');
});

test('it takes two keys, one for tokens and one for yeses', async () => {
  const keys = await createTestKeys();

  await expect(
    loadPlayerKeys({
      PLAYER_TOKEN_SIGNING_KEY: keys.player.privateKey,
      YES_SIGNING_KEY: keys.yes.privateKey,
    }),
  ).toResolve();
});

test('it names the setting that holds a broken key, and prints none of it', async () => {
  const keys = await createTestKeys();

  const broken = keys.yes.privateKey.replace('KEY-----\n', 'KEY-----\n!');

  await expect(
    loadPlayerKeys({
      PLAYER_TOKEN_SIGNING_KEY: keys.player.privateKey,
      YES_SIGNING_KEY: broken,
    }),
  ).rejects.toThrow(new Error('YES_SIGNING_KEY is not an Ed25519 private key in PKCS8 PEM'));
});
