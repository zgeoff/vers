import { createPublicKey } from 'node:crypto';

const publicKeyHeader = '-----BEGIN PUBLIC KEY-----';

// node reads a private key as the public one that it holds, so only the header tells them apart
export function isPublicKey(text: string) {
  if (text.lastIndexOf('-----BEGIN ') !== 0 || !text.startsWith(publicKeyHeader)) {
    return false;
  }

  try {
    return createPublicKey(text).asymmetricKeyType === 'ed25519';
  } catch {
    return false;
  }
}
