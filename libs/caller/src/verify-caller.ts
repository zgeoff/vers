import { decodeJwt, importSPKI, jwtVerify } from 'jose';
import { z } from 'zod';
import {
  ACCOUNT_TOKEN_AUDIENCE,
  ACCOUNT_TOKEN_SECONDS,
  PLAY_TOKEN_SECONDS,
  accountCalls,
} from './constants';
import type { Caller, Health, PublicKeys } from './types';

const issuer = z.enum(['accounts', 'features', 'game', 'operator', 'release', 'web']);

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

    // accounts calls no other service, so every token that it signs is a player's
    if (from === 'accounts') {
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

const session = {
  sub: z.string().min(1),
  sid: z.string().min(1),
  iat: z.int(),
  exp: z.int(),
  kind: z.never().optional(),
};

const playClaims = z.object({
  ...session,
  aud: z.tuple([z.literal('features'), z.literal('game')]),
  call: z.never().optional(),
});

const accountClaims = z.object({
  ...session,
  aud: z.literal(ACCOUNT_TOKEN_AUDIENCE),
  call: z.enum(accountCalls),
});

const playerClaims = z.union([playClaims, accountClaims]);

async function verifyPlayer(token: string, options: Verification): Promise<Caller> {
  if (options.to !== 'features' && options.to !== 'game') {
    return { kind: 'refused' };
  }

  const audience = options.to === 'game' ? ['game', ACCOUNT_TOKEN_AUDIENCE] : 'features';

  for (const key of options.publicKeys.players) {
    try {
      const publicKey = await importSPKI(key, 'EdDSA');

      const verified = await jwtVerify(token, publicKey, {
        issuer: 'accounts',
        audience,
        algorithms: ['EdDSA'],
        currentDate: new Date(options.nowMs),
      });

      const claims = playerClaims.parse(verified.payload);
      const seconds = claims.call === undefined ? PLAY_TOKEN_SECONDS : ACCOUNT_TOKEN_SECONDS;

      if (claims.exp === claims.iat + seconds && claims.iat <= options.nowMs / 1000) {
        return {
          kind: 'player',
          accountID: claims.sub,
          sessionID: claims.sid,
          use: claims.call ?? 'play',
        };
      }
    } catch {
      continue;
    }
  }

  return { kind: 'refused' };
}
