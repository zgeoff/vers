import { expect, test } from 'bun:test';
import { bytesToHex } from '@noble/hashes/utils.js';
import { ORPCError } from '@orpc/client';
import { resolveServiceURL } from '@vers/mock-services';
import { buildMockScopeSecret, mockKeysService } from '@vers/mock-services/keys';
import { resolveTestServiceKeyPair } from '@vers/service-test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { createKeysClient } from './create-keys-client';
import { network } from './mocks/network';
import { readAvatarKeys } from './read-avatar-keys';

async function setupTest() {
  const keyPair = await resolveTestServiceKeyPair();

  return {
    keysClient: createKeysClient({
      keysServiceURL: resolveServiceURL('keys'),
      privateKey: keyPair.privateKey,
    }),
  };
}

test("it reads the avatar's roll key from the keys service", async () => {
  const ctx = await setupTest();

  network.use(mockKeysService.deriveAvatarKey.handler(() => ({ key: 'ab'.repeat(32) })));

  const keys = await readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 1,
    secretRef: 'worldmap',
    secretVersion: 1,
  });

  expect(bytesToHex(keys.rollKey)).toBe('ab'.repeat(32));
});

test("it reads the avatar's worldmap scope secret from the keys service", async () => {
  const ctx = await setupTest();

  const keys = await readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 1,
    secretRef: 'worldmap',
    secretVersion: 1,
  });

  expect(bytesToHex(keys.scopeSecret)).toBe(
    bytesToHex(buildMockScopeSecret('avatar_heron', 'worldmap', 1)),
  );
});

test('it fails with a plain error that names the code and status of a keys refusal', async () => {
  const ctx = await setupTest();

  network.use(
    mockKeysService.deriveScopeSecret.handler(() => {
      throw new ORPCError('NOT_FOUND');
    }),
  );

  const reading = readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 1,
    secretRef: 'worldmap',
    secretVersion: 9,
  });

  await expect(reading).rejects.toThrowWithMessage(Error, 'the keys service failed: NOT_FOUND 404');
});

test('it fails with a plain error that names the keys service for a roll key that is not hex', async () => {
  const ctx = await setupTest();

  network.use(mockKeysService.deriveAvatarKey.handler(() => ({ key: 'gg'.repeat(32) })));

  const reading = readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 1,
    secretRef: 'worldmap',
    secretVersion: 1,
  });

  await expect(reading).rejects.toThrowWithMessage(Error, /^the keys service failed: /u);
});

test('it settles the roll key request before it fails on a scope secret refusal', async () => {
  const ctx = await setupTest();

  const answered: Array<string> = [];

  network.use(
    mockKeysService.deriveAvatarKey.handler(async () => {
      await waitFor(() => {
        invariant(answered.includes('scopeSecret'));
      });

      answered.push('rollKey');

      return { key: 'ab'.repeat(32) };
    }),
    mockKeysService.deriveScopeSecret.handler(() => {
      answered.push('scopeSecret');
      throw new ORPCError('NOT_FOUND');
    }),
  );

  const reading = readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 1,
    secretRef: 'worldmap',
    secretVersion: 9,
  });

  await expect(reading).rejects.toThrowWithMessage(Error, 'the keys service failed: NOT_FOUND 404');

  expect(answered).toStrictEqual(['scopeSecret', 'rollKey']);
});

test('it fails with the first keys refusal when both reads are refused', async () => {
  const ctx = await setupTest();

  const answered: Array<string> = [];

  network.use(
    mockKeysService.deriveAvatarKey.handler(async () => {
      await waitFor(() => {
        invariant(answered.includes('scopeSecret'));
      });

      throw new ORPCError('FORBIDDEN');
    }),
    mockKeysService.deriveScopeSecret.handler(() => {
      answered.push('scopeSecret');
      throw new ORPCError('NOT_FOUND');
    }),
  );

  const reading = readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 1,
    secretRef: 'worldmap',
    secretVersion: 9,
  });

  await expect(reading).rejects.toThrowWithMessage(Error, 'the keys service failed: NOT_FOUND 404');
});

test('it asks the keys service for the roll key of the trade population at the given version', async () => {
  const ctx = await setupTest();

  const requested: Array<unknown> = [];

  network.use(
    mockKeysService.deriveAvatarKey.handler((args) => {
      requested.push(args.input);

      return { key: 'cd'.repeat(32) };
    }),
  );

  await readAvatarKeys(ctx.keysClient, {
    avatarID: 'avatar_heron',
    keyVersion: 3,
    secretRef: 'worldmap',
    secretVersion: 1,
  });

  expect(requested).toStrictEqual([
    { avatarID: 'avatar_heron', keyVersion: 3, population: 'trade' },
  ]);
});
