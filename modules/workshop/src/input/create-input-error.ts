import { ORPCError } from '@orpc/server';
import type { Issue } from '@vers/play/content-check';

export function createInputError(issues: ReadonlyArray<Issue>) {
  return new ORPCError('BAD_REQUEST', { message: 'Input validation failed', data: { issues } });
}
