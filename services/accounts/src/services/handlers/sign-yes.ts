import { writeYes } from '@vers/ledger-contract';
import type { Move } from '@vers/ledger-contract';
import { signText } from '@vers/ledger-contract/sign-text';
import { YES_LASTS_MS } from '../constants';
import { findPlayerSession } from '../find-player-session';
import { recordYes } from '../metrics/record-yes';
import type { ServiceCallDeps } from '../types';

interface YesInput {
  readonly refreshToken: string;
  readonly by: string;
  readonly feature: string;
  readonly key: string;
  readonly moves: ReadonlyArray<Move>;
}

export async function signYes(deps: ServiceCallDeps, input: YesInput) {
  const nowMs = deps.clock.now();
  const session = deps.file.run((tx) => findPlayerSession(tx, input.refreshToken, nowMs));

  if (session === null) {
    return { kind: 'signed-out' as const };
  }

  const by = input.by;
  const untilMs = nowMs + YES_LASTS_MS;

  const text = writeYes({
    accountID: session.accountID,
    by,
    feature: input.feature,
    key: input.key,
    moves: input.moves,
    untilMs,
  });

  const signature = await signText(text, deps.keys.yes);

  recordYes();

  return { kind: 'signed' as const, consent: { by, untilMs, signature } };
}
