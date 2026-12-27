export function addCounter(value: number, increment: number) {
  const total = value + increment;

  if (!Number.isSafeInteger(total)) {
    throw new RangeError('Inexact avatar counter');
  }

  return total;
}
