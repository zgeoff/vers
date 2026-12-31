import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { isPublicKey } from './is-public-key';

function setupTest() {
  const pair = generateKeyPairSync('ed25519');
  const exchange = generateKeyPairSync('x25519');
  const open = pair.publicKey.export({ format: 'pem', type: 'spki' });
  const secret = pair.privateKey.export({ format: 'pem', type: 'pkcs8' });

  const joined = Buffer.concat([
    pair.publicKey.export({ format: 'der', type: 'spki' }),
    pair.privateKey.export({ format: 'der', type: 'pkcs8' }),
  ]).toString('base64');

  return {
    open,
    secret,
    openThenSecret: `${open}${secret}`,
    secretInTheSameBlock: `-----BEGIN PUBLIC KEY-----\n${joined}\n-----END PUBLIC KEY-----\n`,
    anotherKind: exchange.publicKey.export({ format: 'pem', type: 'spki' }),
    noKey: 'key',
  };
}

test('it takes an Ed25519 public key', () => {
  const ctx = setupTest();

  expect(isPublicKey(ctx.open)).toBeTrue();
});

test.each(['secret', 'openThenSecret', 'secretInTheSameBlock', 'anotherKind', 'noKey'] as const)(
  'it refuses %s',
  (name) => {
    const ctx = setupTest();

    expect(isPublicKey(ctx[name])).toBeFalse();
  },
);
