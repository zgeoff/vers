import { createPublicKey } from 'node:crypto';

// node reads a public key out of a private one, and ignores bytes that follow a key, so the text
// must be exactly what the key it holds exports to
export function isPublicKey(text: string) {
  try {
    const key = createPublicKey(text);

    return (
      key.asymmetricKeyType === 'ed25519' &&
      String(key.export({ format: 'pem', type: 'spki' })).trim() === text.trim()
    );
  } catch {
    return false;
  }
}
