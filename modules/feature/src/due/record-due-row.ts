import { metrics } from '@opentelemetry/api';

const rows = metrics.getMeter('@vers/feature').createCounter('vers.features.due_rows', {
  description: 'Rows handed to their feature at their set time, by outcome',
  unit: '{row}',
});

export function recordDueRow(feature: string, outcome: 'failed' | 'handled') {
  rows.add(1, { feature, outcome });
}
