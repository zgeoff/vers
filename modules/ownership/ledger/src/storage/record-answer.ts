import { metrics } from '@opentelemetry/api';
import type { LedgerAnswer } from '@vers/ledger-contract';
import type { State } from '../decisions/types';

const meter = metrics.getMeter('@vers/ledger');

const answers = meter.createCounter('vers.ledger.answers', {
  unit: '{batch}',
  description: 'Feature ledger replies after commit by feature and refusal',
});

const made = meter.createCounter('vers.ledger.made', {
  unit: '{thing}',
  description: 'Counted things issued by feature faucets',
});

export function recordAnswer(
  feature: string,
  answer: LedgerAnswer,
  before: State['faucets'],
  after: State['faucets'],
) {
  answers.add(1, {
    feature,
    answer: answer.kind,
    refusal: answer.kind === 'refused' ? answer.why : 'none',
  });

  for (const [index, row] of after.entries()) {
    const amount = row.amount - (before[index]?.amount ?? 0);

    if (amount > 0) {
      made.add(amount, { feature, name: row.name });
    }
  }
}
