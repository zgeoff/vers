import type { GameAnswer } from '@vers/device';
import { match } from 'ts-pattern';
import { CallStatusError } from './call-status-error';

export async function readGameAnswer<Value>(reply: Promise<Value>): Promise<GameAnswer<Value>> {
  try {
    const value = await reply;

    return { kind: 'answered', value };
  } catch (error) {
    return { kind: pickFailure(error) };
  }
}

function pickFailure(error: unknown) {
  return match(error instanceof CallStatusError && error.status)
    .with(401, () => 'session-expired' as const)
    .with(404, () => 'not-found' as const)
    .with(426, () => 'app-outdated' as const)
    .otherwise(() => 'no-answer' as const);
}
