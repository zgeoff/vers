// Drops one piece at a time while the failure stays, from halves down to single steps.
export async function runShrink<T>(
  steps: ReadonlyArray<T>,
  probeFailure: (candidate: ReadonlyArray<T>) => Promise<boolean>,
): Promise<ReadonlyArray<T>> {
  let current = steps;
  let size = Math.ceil(steps.length / 2);

  while (size >= 1) {
    let start = 0;

    while (start < current.length) {
      const candidate = current.toSpliced(start, size);

      const isFailing = await probeFailure(candidate);

      if (isFailing) {
        current = candidate;
      } else {
        start += size;
      }
    }

    if (size === 1) {
      break;
    }

    size = Math.floor(size / 2);
  }

  return current;
}
