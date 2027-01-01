import { movesSchema, nameSchema } from '@vers/ledger-contract';
import type { Ask, Consent } from '@vers/ledger-contract';
import type { Clock } from '@zgeoff/std';
import { z } from 'zod';

interface QuestionParts {
  readonly clock: Pick<Clock, 'sleep'>;

  // the player's signature on these exact moves, or null when they don't agree
  readonly askPlayer: (ask: Ask) => Promise<Consent | null>;
}

interface Answer {
  readonly kind: string;
}

const MOST_QUESTIONS = 2;

const needsYesSchema = z.object({
  ask: z.strictObject({ key: nameSchema, moves: movesSchema }),
});

// Makes a call that takes goods from the player. It asks the player when the call needs their yes,
// and sends a yes whose answer was lost again, which pays once.
export async function submitWithQuestion<Given extends Answer>(
  parts: QuestionParts,
  call: (yes: Consent | null) => Promise<Given>,
): Promise<Exclude<Given, { readonly kind: 'needs-yes' }> | { readonly kind: 'cancelled' }> {
  let answer = await call(null);

  for (let asked = 0; asked < MOST_QUESTIONS; asked += 1) {
    if (isFinal(answer)) {
      return answer;
    }

    const yes = await parts.askPlayer(needsYesSchema.parse(answer).ask);

    if (yes === null) {
      return { kind: 'cancelled' };
    }

    answer = await submitYes(parts.clock, () => call(yes));
  }

  if (isFinal(answer)) {
    return answer;
  }

  throw new Error('The feature refused two yeses that were just signed');
}

function isFinal<Given extends Answer>(
  answer: Given,
): answer is Exclude<Given, { readonly kind: 'needs-yes' }> {
  return answer.kind !== 'needs-yes';
}

const RETRY_MS = [1000, 2000, 4000];

async function submitYes<Given extends Answer>(
  clock: Pick<Clock, 'sleep'>,
  send: () => Promise<Given>,
): Promise<Given> {
  let answer = await send();

  for (const waitMs of RETRY_MS) {
    if (answer.kind !== 'unknown') {
      return answer;
    }

    await clock.sleep(waitMs);

    answer = await send();
  }

  return answer;
}
