import { buildGoldContent } from '@vers/rules/fixtures';

interface CountRow {
  readonly name: string;
  readonly amount: number;
}

const most = new Map(buildGoldContent().counted.map((thing) => [thing.name, thing.most]));

// What a fight's pay adds to an avatar that holds these counts already. A pay fills up to the most
// that the content lets one avatar hold, and leaves out the rest.
export function fillCounts(
  paid: ReadonlyArray<CountRow>,
  held: ReadonlyArray<CountRow>,
): Array<CountRow> {
  return paid.flatMap((count) => {
    const before = held.find((row) => row.name === count.name)?.amount ?? 0;
    const amount = Math.min(count.amount, (most.get(count.name) ?? 0) - before);

    return amount > 0 ? [{ name: count.name, amount }] : [];
  });
}
