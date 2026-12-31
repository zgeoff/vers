import type { Figure } from './types';

export function formatAmount(value: number, figure: Pick<Figure, 'digits' | 'unit'>): string {
  const digits = figure.digits;

  const text = value.toLocaleString('en', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  return `${text}${figure.unit}`;
}
