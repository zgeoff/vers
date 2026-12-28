import { decodeJwt, importSPKI, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Caller, Health, PublicKeys } from './types';

const issuer = z.enum(['accounts', 'features', 'game', 'operator', 'publisher', 'release']);

interface Verification {
  publicKeys: PublicKeys;
  to: Health['service'];
  nowMs: number;
}

export async function verifyCaller(request: Request, options: Verification): Promise<Caller> {
  const token = request.headers.get('authorization')?.match(/^Bearer (?<token>\S+)$/iu)?.[1];

  if (token === undefined) {
    return { kind: 'refused' };
  }

  try {
    const claims = decodeJwt(token);
    const from = issuer.parse(claims.iss);

    if (from === 'accounts' && Array.isArray(claims.aud)) {
      return await verifyPlayer(token, options);
    }

    for (const key of options.publicKeys.services[from]) {
      try {
        const publicKey = await importSPKI(key, 'EdDSA');

        const verified = await jwtVerify(token, publicKey, {
          issuer: from,
          audience: options.to,
          currentDate: new Date(options.nowMs),
          algorithms: ['EdDSA'],
          requiredClaims: ['iat', 'exp'],
        });

        const payload = verified.payload;

        if (
          payload['kind'] === 'service' &&
          payload.aud === options.to &&
          payload.iat !== undefined &&
          payload.iat <= options.nowMs / 1000 &&
          payload.exp === payload.iat + 60
        ) {
          return { kind: 'service', from };
        }
      } catch {
        continue;
      }
    }
  } catch {
    return { kind: 'refused' };
  }

  return { kind: 'refused' };
}

const player = z.object({
  sub: z.string().min(1),
  sid: z.string().min(1),
  iat: z.int(),
  exp: z.int(),
  aud: z.array(z.enum(['game', 'features'])).length(2),
  kind: z.never().optional(),
});

async function verifyPlayer(token: string, options: Verification): Promise<Caller> {
  if (options.to !== 'features' && options.to !== 'game') {
    return { kind: 'refused' };
  }

  for (const key of options.publicKeys.players) {
    try {
      const publicKey = await importSPKI(key, 'EdDSA');

      const verified = await jwtVerify(token, publicKey, {
        issuer: 'accounts',
        audience: options.to,
        algorithms: ['EdDSA'],
        currentDate: new Date(options.nowMs),
      });

      const claims = player.parse(verified.payload);

      if (
        claims.aud[0] !== claims.aud[1] &&
        claims.exp === claims.iat + 300 &&
        claims.iat <= options.nowMs / 1000
      ) {
        return { kind: 'player', accountID: claims.sub, sessionID: claims.sid };
      }
    } catch {
      continue;
    }
  }

  return { kind: 'refused' };
}
