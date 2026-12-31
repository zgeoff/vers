import type { Content } from '@vers/workshop-contract';
import { collectNumbers } from '@vers/workshop/numbers';
import { formatName } from '../numbers/format-name';

interface NumberChange {
  readonly path: string;
  readonly name: string;

  // null on the side that lacks the number
  readonly live: number | null;
  readonly draft: number | null;
}

// Each number that a publish changes, adds or takes away.
export function collectChanges(live: Content, draft: Content): Array<NumberChange> {
  const before = new Map(collectNumbers(live).map((entry) => [entry.path, entry.value]));
  const after = new Map(collectNumbers(draft).map((entry) => [entry.path, entry.value]));
  const paths = new Set([...after.keys(), ...before.keys()]);

  return [...paths]
    .filter((path) => before.get(path) !== after.get(path))
    .map((path) => ({
      path,
      name: path
        .split('.')
        .map((part) => formatName(part))
        .join(' › '),
      live: before.get(path) ?? null,
      draft: after.get(path) ?? null,
    }));
}
