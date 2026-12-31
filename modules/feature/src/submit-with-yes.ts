import type { Ask, Consent } from '@vers/ledger-contract';
import type { FeatureLedger } from '@vers/play/contract';
import type { PayAnswer } from './types';

export async function submitWithYes(
  ledger: FeatureLedger,
  ask: Ask,
  yes: Consent | null,
): Promise<PayAnswer> {
  if (yes === null) {
    return { kind: 'needs-yes', ask };
  }

  const answer = await ledger.submit({ ...ask, consents: [yes] });

  return answer.kind === 'refused' && answer.why === 'no-consent'
    ? { kind: 'needs-yes', ask }
    : answer;
}
