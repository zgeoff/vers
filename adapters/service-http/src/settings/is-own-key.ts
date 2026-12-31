import { createPrivateKey, createPublicKey } from 'node:crypto';

export function isOwnKey(privateKey: string, publicKeys: ReadonlyArray<string>): boolean {
  // jose signs the tokens, and unlike node:crypto it refuses a PEM with anything before this line
  if (!privateKey.startsWith('-----BEGIN PRIVATE KEY-----')) {
    return false;
  }

  try {
    const own = createPublicKey(createPrivateKey(privateKey));

    return publicKeys.some((publicKey) => createPublicKey(publicKey).equals(own));
  } catch {
    return false;
  }
}
