import type { Plan } from '@vers/play/contract';

interface SaveClock {
  readonly prepared: number;
  readonly current: number;
  readonly nowMs: number;
  readonly clockSeenMs: number;
}

export function resolveSave(clock: SaveClock, current: Plan | null, next: Plan | null) {
  if (clock.prepared !== clock.current || clock.nowMs < clock.clockSeenMs) {
    return { kind: 'moved' } as const;
  }

  const plan = current && (!next || current.number >= next.number) ? current : next;

  return { kind: 'ready', plan } as const;
}

export function resolvePrefix(
  positions: ReadonlyMap<string | null, { readonly position: number; readonly playedMs: number }>,
  lastStoredID: string | null,
  firstRetained: number,
  totalMs: number,
) {
  const prefix = positions.get(lastStoredID);

  if (!prefix || prefix.position + 1 < firstRetained) {
    return { kind: 'missing' } as const;
  }

  return {
    kind: 'ready',
    stored: prefix.position,
    undeliveredMs: totalMs - prefix.playedMs,
  } as const;
}
