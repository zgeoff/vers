import type { AnyORPCError } from '@orpc/client';
import { ResponseError } from '@orpc/client';
import { ERROR_STATUS_MAP } from './error-status-map';

const UNMAPPED_STATUS = 500;

export function readErrorStatus(error: AnyORPCError): number {
  if (error.cause instanceof ResponseError) {
    return error.cause.response.status;
  }

  const statuses: Readonly<Record<string, number>> = ERROR_STATUS_MAP;
  const code = String(error.code);

  return Object.hasOwn(statuses, code) ? (statuses[code] ?? UNMAPPED_STATUS) : UNMAPPED_STATUS;
}
