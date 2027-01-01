import type { Step } from './step-schema';

interface Seen {
  readonly isOpen: boolean;
  readonly isConnected: boolean;
  readonly settlements: number;
}

const TAKEN: ReadonlySet<unknown> = new Set(['answered', 'paid', 'written']);

// A planted fault is never one of these. It strikes later or not at all, so the world counts strikes.
export function isEffective(kind: Step['kind'], before: Seen, after: Seen, answer: unknown) {
  if (kind === 'open-tab' || kind === 'close-tab') {
    return before.isOpen !== after.isOpen;
  }

  if (kind === 'set-connection') {
    return before.isConnected !== after.isConnected;
  }

  if (kind === 'settle') {
    return before.settlements !== after.settlements;
  }

  if (kind === 'pass-time') {
    return true;
  }

  return (
    typeof answer === 'object' && answer !== null && 'kind' in answer && TAKEN.has(answer.kind)
  );
}
