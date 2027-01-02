import { metrics } from '@opentelemetry/api';
import type { LedgerAnswer } from '@vers/ledger-contract';

const releases = metrics.getMeter('@vers/feature').createCounter('vers.features.hold_releases', {
  description: 'Holds of removed features that the kit asked the game to release, by answer',
  unit: '{hold}',
});

export function recordHoldRelease(feature: string, kind: LedgerAnswer['kind']) {
  releases.add(1, { feature, kind });
}
