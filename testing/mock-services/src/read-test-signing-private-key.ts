import * as jose from 'jose';

let privateKeyPromise: Promise<jose.CryptoKey> | undefined;

export function readTestSigningPrivateKey(): Promise<jose.CryptoKey> {
  privateKeyPromise ??= jose.importPKCS8(readDevPrivateKeyPEM(), 'EdDSA', { extractable: true });

  return privateKeyPromise;
}

function readDevPrivateKeyPEM(): string {
  const key = process.env['SIGNING_KEY'];

  if (key === undefined) {
    throw new Error('$SIGNING_KEY is required');
  }

  return key;
}
