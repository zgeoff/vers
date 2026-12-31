interface Range {
  readonly from: number;
  readonly to: number;
  readonly steps: number;
}

// Content and builds hold whole numbers, so two steps that round to one value give one point.
export function buildRangeValues(range: Range): Array<number> {
  const step = (range.to - range.from) / (range.steps - 1);

  const values = Array.from({ length: range.steps }, (_, index) =>
    Math.round(range.from + step * index),
  );

  return [...new Set(values)];
}
