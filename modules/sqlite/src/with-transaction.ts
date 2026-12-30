import { ignoreRejection } from '@zgeoff/std';
import type { Engine } from './types';

export function withTransaction<Value>(engine: Engine, work: () => Value): Value {
  engine.all('BEGIN IMMEDIATE', []);

  try {
    const answer = work();

    checkSynchronous(answer);

    engine.all('COMMIT', []);

    return answer;
  } catch (error) {
    try {
      engine.all('ROLLBACK', []);
    } catch {
      // SQLite can roll back a full disk error itself.
    }

    throw error;
  }
}

export function checkSynchronous(answer: unknown) {
  if (
    answer !== null &&
    (typeof answer === 'object' || typeof answer === 'function') &&
    'then' in answer &&
    typeof answer.then === 'function'
  ) {
    if (answer instanceof Promise) {
      ignoreRejection(
        answer,
        'The caller receives the synchronous refusal and the transaction rolls back',
      );
    }

    throw new TypeError('A SQLite transaction must finish synchronously');
  }
}
