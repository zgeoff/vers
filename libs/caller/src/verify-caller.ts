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
    const from = issuer.parse(decodeJwt(token).iss);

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
