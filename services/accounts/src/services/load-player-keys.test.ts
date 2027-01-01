import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import * as z from 'zod';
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

test.each(['../../.env.development', '../../../../apps/web/stack.env'])(
  'it takes the committed throwaway keys of %s',
  async (path) => {
    const text = await Bun.file(join(import.meta.dir, path)).text();

    const settings = z
      .object({ PLAYER_TOKEN_SIGNING_KEY: z.string(), YES_SIGNING_KEY: z.string() })
      .parse(parseEnv(text));

    await expect(loadPlayerKeys(settings)).toResolve();
  },
);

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
