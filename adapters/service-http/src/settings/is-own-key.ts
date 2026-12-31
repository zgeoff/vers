import { createPrivateKey, createPublicKey } from 'node:crypto';

// Whether a private key signs for one of these public ones, all in PEM.
export function isOwnKey(privateKey: string, publicKeys: ReadonlyArray<string>): boolean {
  try {
    const own = createPublicKey(createPrivateKey(privateKey));

    return publicKeys.some((publicKey) => createPublicKey(publicKey).equals(own));
  } catch {
    return false;
  }
}
