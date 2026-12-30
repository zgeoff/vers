import type { SigningKeySet } from '@vers/accounts-contract';
import * as jose from 'jose';
import { readTestSigningPrivateKey } from './read-test-signing-private-key';

let cached: Promise<{ keyID: string; keySet: SigningKeySet }> | undefined;

// the same dev key mints every test access token, so the published set is one EdDSA key whose id
// is its thumbprint, the way the real service publishes its RS256 key
export function resolveTestSigningKeySet(): Promise<{ keyID: string; keySet: SigningKeySet }> {
  cached ??= readPublishedTestKey();

  return cached;
}

async function readPublishedTestKey(): Promise<{ keyID: string; keySet: SigningKeySet }> {
  const privateKey = await readTestSigningPrivateKey();
  const exported = await jose.exportJWK(privateKey);

  const publicJWK = { crv: String(exported.crv), kty: String(exported.kty), x: String(exported.x) };

  const keyID = await jose.calculateJwkThumbprint(publicJWK);

  return { keyID, keySet: { keys: [{ ...publicJWK, alg: 'EdDSA', kid: keyID, use: 'sig' }] } };
}
