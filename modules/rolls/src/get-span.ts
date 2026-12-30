export function getSpan(min: number, max: number): number {
  const span = max - min + 1;

  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || span < 1) {
    throw new RangeError('Invalid roll range');
  }

  return span;
}
