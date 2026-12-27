import { SignJWT, importPKCS8 } from 'jose';
import type { CallingService, Health } from './types';

interface SignatureOptions {
  from: CallingService;
  to: Health['service'];
  privateKey: CryptoKey | string;
  nowMs: number;
}

export async function signServiceToken(options: SignatureOptions) {
  const now = Math.floor(options.nowMs / 1000);

  const key =
    typeof options.privateKey === 'string'
      ? await importPKCS8(options.privateKey, 'EdDSA')
      : options.privateKey;

  return new SignJWT({ kind: 'service' })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuer(options.from)
    .setAudience(options.to)
    .setIssuedAt(now)
    .setExpirationTime(now + 60)
    .sign(key);
}
