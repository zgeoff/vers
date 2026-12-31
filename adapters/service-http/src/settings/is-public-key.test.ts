import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { isPublicKey } from './is-public-key';

test('it takes an Ed25519 public key and nothing else', () => {
  const pair = generateKeyPairSync('ed25519');
  const exchange = generateKeyPairSync('x25519');
  const open = String(pair.publicKey.export({ format: 'pem', type: 'spki' }));
  const secret = String(pair.privateKey.export({ format: 'pem', type: 'pkcs8' }));
  const other = String(exchange.publicKey.export({ format: 'pem', type: 'spki' }));

  const joined = Buffer.concat([
    pair.publicKey.export({ format: 'der', type: 'spki' }),
    pair.privateKey.export({ format: 'der', type: 'pkcs8' }),
  ]).toString('base64');

  const answers = {
    open: isPublicKey(open),
    secretInTheSameBlock: isPublicKey(
      `-----BEGIN PUBLIC KEY-----\n${joined}\n-----END PUBLIC KEY-----\n`,
    ),
    secret: isPublicKey(secret),
    openThenSecret: isPublicKey(`${open}${secret}`),
    anotherKind: isPublicKey(other),
    noKey: isPublicKey('key'),
  };

  expect(answers).toStrictEqual({
    open: true,
    secretInTheSameBlock: false,
    secret: false,
    openThenSecret: false,
    anotherKind: false,
    noKey: false,
  });
});
