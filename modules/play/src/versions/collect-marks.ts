import type { Account, Mark } from '@vers/ledger-contract';
import type { ContentDocument } from '@vers/rules';

// The marks that an avatar's next start can name: each counted thing that it has and that a drop of
// one of these contents needs. A start must list them by name.
export function collectMarks(
  contents: ReadonlyArray<Pick<ContentDocument, 'drops'>>,
  counts: Account['counts'],
): ReadonlyArray<Mark> {
  const needed = new Set(
    contents.flatMap((content) =>
      content.drops.flatMap((enemy) => enemy.gives.map((line) => line.needs)),
    ),
  );

  return counts
    .filter((count) => needed.has(count.name))
    .map((count) => ({ name: count.name, grantID: count.grantID }))
    .toSorted((left, right) => (left.name < right.name ? -1 : 1));
}
