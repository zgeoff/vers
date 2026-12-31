import { signPlayerToken } from '@vers/caller';
import type { TokenUse } from '@vers/caller';
import { decodeJwt } from 'jose';
import invariant from 'tiny-invariant';
import { findPlayerSession } from '../find-player-session';
import type { ServiceCallDeps } from '../types';

interface TokenInput {
  readonly refreshToken: string;
  readonly use: TokenUse;
}

export async function createPlayerToken(deps: ServiceCallDeps, input: TokenInput) {
  const nowMs = deps.clock.now();
  const session = deps.file.run((tx) => findPlayerSession(tx, input.refreshToken, nowMs));

  if (session === null) {
    return { kind: 'signed-out' as const };
  }

  const token = await signPlayerToken({ ...session, use: input.use, nowMs }, deps.keys.token);

  const expiresAt = decodeJwt(token).exp;

  invariant(expiresAt !== undefined, 'a player token always ends');

  return {
    kind: 'token' as const,
    token,
    accountID: session.accountID,
    expiresAtMs: expiresAt * 1000,
  };
}
