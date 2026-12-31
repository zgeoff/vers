import type { SentWearFact } from '@vers/rules';

export function parseStoredFact(text: string | null): SentWearFact {
  const value: unknown = JSON.parse(text ?? 'null');

  if (!isStoredFact(value)) {
    throw new Error('Invalid stored gear fact');
  }

  return value;
}

function isStoredFact(value: unknown): value is SentWearFact {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    value.kind === 'wear' &&
    'id' in value &&
    typeof value.id === 'string' &&
    'class' in value &&
    typeof value.class === 'string' &&
    'rightID' in value &&
    typeof value.rightID === 'string' &&
    'lines' in value &&
    Array.isArray(value.lines) &&
    value.lines.every(isLine)
  );
}

function isLine(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'stat' in value &&
    typeof value.stat === 'string' &&
    'amount' in value &&
    Number.isSafeInteger(value.amount)
  );
}
