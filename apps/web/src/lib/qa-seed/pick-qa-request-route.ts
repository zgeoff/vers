import { createHash, timingSafeEqual } from 'node:crypto';
import type { GameQACall, QARequestRefusal } from './types';

export interface PickQARequestRouteInput {
  readonly authorization: string | null;
  readonly configuredToken: string | undefined;
  readonly procedurePath: ReadonlyArray<string>;
}

export type QARequestRoute =
  | { readonly kind: 'accounts'; readonly procedure: string }
  | { readonly kind: 'game'; readonly call: GameQACall }
  | { readonly kind: 'refused'; readonly reason: QARequestRefusal };

const ACCOUNTS_PROCEDURES = new Set(['qa/createUser', 'qa/getUser', 'qa/removeUser']);

const GAME_CALLS: ReadonlyArray<GameQACall> = ['createTestAvatar', 'resetTestAccount'];

export function pickQARequestRoute(input: Readonly<PickQARequestRouteInput>): QARequestRoute {
  if (input.configuredToken === undefined) {
    return { kind: 'refused', reason: 'disabled' };
  }

  if (!isQASeedToken(input.authorization, input.configuredToken)) {
    return { kind: 'refused', reason: 'unauthorized' };
  }

  const procedure = input.procedurePath.join('/');

  if (ACCOUNTS_PROCEDURES.has(procedure)) {
    return { kind: 'accounts', procedure };
  }

  const call = GAME_CALLS.find((name) => name === procedure);

  return call === undefined
    ? { kind: 'refused', reason: 'unknown-procedure' }
    : { kind: 'game', call };
}

const BEARER_PREFIX = 'Bearer ';

// comparing fixed-length digests keeps the comparison's time independent of the token's length
// and of how much of a guess matches
function isQASeedToken(authorization: string | null, configuredToken: string): boolean {
  if (authorization === null || !authorization.startsWith(BEARER_PREFIX)) {
    return false;
  }

  const presented = authorization.slice(BEARER_PREFIX.length);

  return timingSafeEqual(hashToken(presented), hashToken(configuredToken));
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
