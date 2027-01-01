import { expect, test } from 'bun:test';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { loadUserKeys } from './load-user-keys';

test('it publishes the active key first, then the key that it replaced', async () => {
  const active = await generateKeyPair('RS256', { extractable: true });
  const retired = await generateKeyPair('RS256', { extractable: true });

  const keys = await loadUserKeys({
    JWT_SIGNING_PRIVKEY: await exportPKCS8(active.privateKey),
    JWT_SIGNING_RETIRED_PUBKEY: await exportSPKI(retired.publicKey),
  });

  expect(keys.keySet.keys).toHaveLength(2);
  expect(keys.keySet.keys[0]?.kid).toBe(keys.activeKeyID);
});

test.each(['JWT_SIGNING_PRIVKEY', 'JWT_SIGNING_RETIRED_PUBKEY'])(
  'it names %s when it holds a broken key, and prints none of it',
  async (name) => {
    const pair = await generateKeyPair('RS256', { extractable: true });

    const settings = {
      JWT_SIGNING_PRIVKEY: await exportPKCS8(pair.privateKey),
      [name]: 'part of a secret',
    };

    await expect(loadUserKeys(settings)).rejects.toThrow(
      new Error(`${name} is not an RS256 key in PEM`),
    );
  },
);
