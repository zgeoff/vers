import type { Step } from './step-schema';

interface Seen {
  readonly isOpen: boolean;
  readonly isConnected: boolean;
  readonly settlements: number;

  // the ledger's batches that a feature asked for
  readonly batches: number;
}

// the answers that say a step did what it asked
const DONE: ReadonlySet<string> = new Set([
  'written',
  'saved',
  'paid',
  'signed-in',
  'signed-out',
  'shipped',
]);

// A planted fault is never one of these. It strikes later or not at all, so the world counts strikes.
export function isEffective(kind: Step['kind'], before: Seen, after: Seen, answer: unknown) {
  if (kind === 'open-tab' || kind === 'close-tab') {
    return before.isOpen !== after.isOpen;
  }

  if (kind === 'set-connection') {
    return before.isConnected !== after.isConnected;
  }

  if (kind === 'settle' || kind === 'wait-for-pay') {
    return before.settlements !== after.settlements;
  }

  // a feature's own refusal comes back as an answer, and only the ledger shows that goods moved
  if (kind === 'call') {
    return before.batches !== after.batches;
  }

  if (kind === 'pass-time') {
    return true;
  }

  return (
    typeof answer === 'object' &&
    answer !== null &&
    'kind' in answer &&
    typeof answer.kind === 'string' &&
    DONE.has(answer.kind)
  );
}
