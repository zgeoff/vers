import type { StageMoment } from '../play/create-frame-feed';

export function buildMockHit(atMs: number, lostMilli: number): StageMoment {
  return {
    atUs: atMs * 1000,
    kind: 'hit-finished',
    hit: { id: 1, by: 'avatar-0', to: 'enemy-0', skill: 'weapon', damageMilli: lostMilli },
    lost: { lostMilli, leftMilli: 0 },
  };
}
