import { isRecord } from '@zgeoff/std';
import type { CopyQuestion } from './types';

// null for a question of another build that this one doesn't know
export function readCopyQuestion(data: unknown): CopyQuestion | null {
  if (!isRecord(data)) {
    return null;
  }

  if (data['kind'] === 'take-over') {
    return { kind: 'take-over' };
  }

  const path = data['path'];

  return data['kind'] === 'has-file' && typeof path === 'string'
    ? { kind: 'has-file', path }
    : null;
}
