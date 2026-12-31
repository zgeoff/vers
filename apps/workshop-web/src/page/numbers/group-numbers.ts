import type { NumberAt } from '@vers/workshop/numbers';
import { formatName } from './format-name';

export interface NumberRow extends NumberAt {
  readonly label: string;

  // null when the live content has no such number
  readonly live: number | null;
}

export interface NumberGroup {
  readonly name: string;
  readonly rows: ReadonlyArray<NumberRow>;
}

interface Filter {
  readonly text: string;
  readonly isChangedOnly: boolean;
}

const GROUP_DEPTH = 3;

// One group for each enemy, pool, item or activity, in the content's own order.
export function groupNumbers(
  numbers: ReadonlyArray<NumberAt>,
  live: ReadonlyArray<NumberAt>,
  filter: Filter,
): Array<NumberGroup> {
  const liveValues = new Map(live.map((entry) => [entry.path, entry.value]));

  const words = filter.text.toLowerCase().split(/\s+/u);

  const groups = new Map<string, Array<NumberRow>>();

  for (const entry of numbers) {
    const parts = entry.path.split('.').map((part) => formatName(part));
    const depth = Math.min(GROUP_DEPTH, parts.length - 1);
    const name = parts.slice(0, depth).join(' › ');
    const label = parts.slice(depth).join(' › ');
    const liveValue = liveValues.get(entry.path) ?? null;
    const searched = `${entry.path} ${name} ${label}`.toLowerCase();

    if (
      words.every((word) => searched.includes(word)) &&
      (!filter.isChangedOnly || liveValue !== entry.value)
    ) {
      const rows = groups.get(name) ?? [];

      rows.push({ ...entry, label, live: liveValue });
      groups.set(name, rows);
    }
  }

  return Array.from(groups, ([name, rows]) => ({ name, rows }));
}
