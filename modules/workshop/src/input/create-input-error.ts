import { ORPCError } from '@orpc/server';
import type { Issue } from './types';

export function createInputError(issues: ReadonlyArray<Issue>) {
  return new ORPCError('BAD_REQUEST', { message: 'Input validation failed', data: { issues } });
}
