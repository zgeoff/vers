import type { FrameItem, Swing } from '../types';

export type Swings = ReadonlyMap<string, Swing>;

// How long each fighter's swing lasts. A frame says how much of it is done in thousandths, which is
// too coarse near the end, so the first frame that shows a swing decides.
export function updateSwings(previous: Swings, shown: FrameItem): Swings {
  const frame = shown.frame;

  const swings = new Map<string, Swing>();

  for (const fighter of frame.fighters) {
    const next = fighter.next;
    const known = previous.get(fighter.id);

    if (next.readyAtMs === null) {
      continue;
    }

    if (known && known.readyAtMs === next.readyAtMs) {
      swings.set(fighter.id, known);
      continue;
    }

    const left = 1 - next.progressPerMille / 1000;
    const leftMs = next.readyAtMs - frame.atMs;

    // a swing that lands in this very frame is over before its length would show
    const intervalMs = left > 0 && leftMs > 0 ? leftMs / left : 1000;

    swings.set(fighter.id, { readyAtMs: next.readyAtMs, intervalMs });
  }

  return swings;
}
