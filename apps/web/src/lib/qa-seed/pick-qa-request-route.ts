import { createHash, timingSafeEqual } from 'node:crypto';
import type { QARequestRefusal, QAService } from './types';

export interface PickQARequestRouteInput {
  readonly authorization: string | null;
  readonly configuredToken: string | undefined;
  readonly procedurePath: ReadonlyArray<string>;
}

export type QARequestRoute =
  | { readonly kind: 'forwarded'; readonly procedure: string; readonly service: QAService }
  | { readonly kind: 'refused'; readonly reason: QARequestRefusal };

const QA_PROCEDURES: ReadonlyMap<string, QAService> = new Map([
  ['createQAAccount', 'activity'],
  ['qa/createUser', 'accounts'],
  ['qa/getUser', 'accounts'],
  ['qa/removeUser', 'accounts'],
]);

export function pickQARequestRoute(input: Readonly<PickQARequestRouteInput>): QARequestRoute {
  if (input.configuredToken === undefined) {
    return { kind: 'refused', reason: 'disabled' };
  }

  if (!isQASeedToken(input.authorization, input.configuredToken)) {
    return { kind: 'refused', reason: 'unauthorized' };
  }

  const procedure = input.procedurePath.join('/');
  const service = QA_PROCEDURES.get(procedure);

  return service === undefined
    ? { kind: 'refused', reason: 'unknown-procedure' }
    : { kind: 'forwarded', procedure, service };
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
