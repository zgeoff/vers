import type { FeatureAnswer, FeatureCall } from '@vers/feature-contract';
import type { Ask, Consent } from '@vers/ledger-contract';
import { movesSchema } from '@vers/ledger-contract';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

type Input = FeatureCall['input'];

const askSchema = z.object({ key: z.string(), moves: movesSchema });
const needsYes = z.object({ kind: z.literal('needs-yes'), ask: askSchema });

// Sends a feature's call as its screen does, and agrees to whatever the call asks. A contract
// refuses an input that lacks its `yes` field, so the caller never has to know which calls have one.
export async function callWithYes(
  call: (input: Input) => Promise<FeatureAnswer>,
  signYes: (ask: Ask) => Promise<Consent>,
  sent: Input,
): Promise<FeatureAnswer> {
  const plain = await call(sent);

  if (!isRecord(sent)) {
    return plain;
  }

  const unsigned = plain.kind === 'bad-input' ? await call({ ...sent, yes: null }) : plain;

  if (unsigned.kind !== 'answered') {
    return unsigned;
  }

  const asked = needsYes.safeParse(unsigned.answer);

  if (!asked.success) {
    return unsigned;
  }

  const yes = await signYes(asked.data.ask);

  return call({ ...sent, yes: { ...yes } });
}
