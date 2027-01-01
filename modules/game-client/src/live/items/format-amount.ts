import { match } from 'ts-pattern';
import type { ContentWords } from './types';

type Unit = ContentWords['stats'][number]['unit'];

// The size of an amount in whole points or whole percent, with no sign. The rules count thousandths
// of a point and millionths of a chance, and a small amount never reads as nothing.
export function formatAmount(amount: number, unit: Unit): string {
  const least = amount === 0 ? 0 : 1;
  const size = Math.abs(amount);

  return match(unit)
    .with('points', () => `${Math.max(least, Math.round(size / 1000))}`)
    .with('chance', () => `${Math.max(least, Math.round(size / 10_000))}%`)
    .exhaustive();
}
