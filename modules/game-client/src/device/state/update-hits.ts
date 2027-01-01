import type { FrameItem, ShownHit } from '../types';

// as long as its number floats
const SHOWN_MS = 900;

// The hits whose numbers still float once this frame shows. The fight's own clock ages them, so a
// screen that opens again never repeats old ones.
export function updateHits(
  previous: ReadonlyArray<ShownHit>,
  shown: FrameItem,
): ReadonlyArray<ShownHit> {
  const atMs = shown.frame.atMs;

  const hits = previous.filter(
    (hit) => hit.stageID === shown.stageID && hit.atMs <= atMs && atMs - hit.atMs < SHOWN_MS,
  );

  for (const [index, landed] of shown.hits.entries()) {
    if (landed.lostMilli > 0) {
      const before = hits.findLast((hit) => hit.to === landed.to);

      hits.push({
        id: `${shown.stageID} ${atMs} ${index}`,
        stageID: shown.stageID,
        atMs,
        to: landed.to,
        effect: landed.effect,
        lostMilli: landed.lostMilli,
        lane: before ? before.lane + 1 : 0,
      });
    }
  }

  return hits;
}
