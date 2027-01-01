import { SignJWT, importPKCS8 } from 'jose';
import type { ActingPlayer, CallingService, Health } from './types';

interface SignatureOptions {
  from: CallingService;
  to: Health['service'];
  privateKey: CryptoKey | string;
  nowMs: number;
  player?: ActingPlayer | undefined;
}

export async function signServiceToken(options: SignatureOptions) {
  const now = Math.floor(options.nowMs / 1000);

  const key =
    typeof options.privateKey === 'string'
      ? await importPKCS8(options.privateKey, 'EdDSA')
      : options.privateKey;

  const player = options.player;

  const claims = {
    kind: 'service',
    ...(player !== undefined && { sub: player.accountID }),
    ...(player !== undefined && player.sessionID !== null && { sid: player.sessionID }),
  };

  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuer(options.from)
    .setAudience(options.to)
    .setIssuedAt(now)
    .setExpirationTime(now + 60)
    .sign(key);
}
