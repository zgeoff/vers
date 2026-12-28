import { createPublicKey, verify } from 'node:crypto';
import type { GameParts } from '@vers/play';

export function createConsentVerifier(yeses: ReadonlyArray<string>): GameParts['signer'] {
  const keys = yeses.map((pem) => {
    const key = createPublicKey(pem);

    if (key.asymmetricKeyType !== 'ed25519') {
      throw new Error('Expected an Ed25519 consent key');
    }

    return key;
  });

  return {
    isSigned: (consent, text) => {
      const signature = Buffer.from(consent.signature, 'base64url');

      if (signature.length !== 64 || signature.toString('base64url') !== consent.signature) {
        return Promise.resolve(false);
      }

      const bytes = Buffer.from(text, 'utf8');
      const valid = keys.some((key) => verify(null, bytes, key, signature));

      return Promise.resolve(valid);
    },
  };
}
