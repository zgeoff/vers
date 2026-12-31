type Direction = 'back' | 'forward';

// The time of the nearest moment on that side, or null at that end of the fight.
export function pickStepTime(
  times: ReadonlyArray<number>,
  atSeconds: number,
  direction: Direction,
): number | null {
  const time =
    direction === 'back'
      ? times.findLast((entry) => entry < atSeconds)
      : times.find((entry) => entry > atSeconds);

  return time ?? null;
}
