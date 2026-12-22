import { ORPCError } from '@orpc/client';
import { readErrorStatus } from '@vers/contract-base';

const TOO_MANY_REQUESTS_STATUS = 429;

export function isRateLimitedError(error: unknown): boolean {
  return error instanceof ORPCError && readErrorStatus(error) === TOO_MANY_REQUESTS_STATUS;
}
