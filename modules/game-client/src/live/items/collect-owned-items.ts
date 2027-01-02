import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { buildItemWords } from './build-item-words';
import { formatLine } from './format-line';
import type { ContentWords, OwnedItem, OwnedRow } from './types';

interface OwnedInput {
  // undefined until the game has listed them
  readonly rows: ReadonlyArray<OwnedRow> | undefined;
  readonly gear: ShownAvatar['gear'];
  readonly words: ContentWords;
  readonly slots: NonNullable<DeviceOutputs['readContent']>['slots'];
}

// Everything that the avatar owns: what it wears first, then the rarest. An item that the device
// keeps and the game hasn't listed yet has the name of the slot it fits.
export function collectOwnedItems(input: OwnedInput): ReadonlyArray<OwnedItem> {
  const rows = input.rows ?? [];

  const listed = new Set(rows.map((row) => row.item.id));

  const rarities = input.words.titles
    .filter((title) => title.kind === 'rarity')
    .map((title) => title.name);

  return [
    ...rows.map((row) => ({
      rarity: rarities.indexOf(row.item.rarity),
      shown: buildListedItem(row, input),
    })),
    ...input.gear.ready
      .filter((kept) => !listed.has(kept.itemID))
      .map((kept) => ({ rarity: -1, shown: buildKeptItem(kept, input) })),
  ]
    .toSorted(
      (left, right) =>
        calculateRank(left.shown) - calculateRank(right.shown) ||
        right.rarity - left.rarity ||
        left.shown.name.localeCompare(right.shown.name, 'en'),
    )
    .map((item) => item.shown);
}

function buildListedItem(row: OwnedRow, input: OwnedInput): OwnedItem {
  const words = buildItemWords(row.item, input.words);

  return {
    id: words.id,
    name: words.name,
    lines: words.lines,
    class: row.item.class,
    state: pickState(row, input.gear),
  };
}

function pickState(row: OwnedRow, gear: ShownAvatar['gear']): OwnedItem['state'] {
  const itemID = row.item.id;

  if (Object.values(gear.worn).includes(itemID)) {
    return 'worn';
  }

  if (gear.ready.some((kept) => kept.itemID === itemID)) {
    return 'ready';
  }

  return match(row)
    .with({ kind: 'held' }, () => 'in-use' as const)
    .with({ kind: 'free' }, () => 'free' as const)
    .exhaustive();
}

function buildKeptItem(
  kept: ShownAvatar['gear']['ready'][number],
  input: Pick<OwnedInput, 'gear' | 'slots' | 'words'>,
): OwnedItem {
  return {
    id: kept.itemID,
    name: input.slots.find((slot) => slot.takes.includes(kept.class))?.title ?? kept.class,

    // a base and an affix can both change one stat
    lines: kept.lines.map((line, index) => ({
      id: `${index} ${line.stat}`,
      text: formatLine(line, input.words.stats),
    })),
    class: kept.class,
    state: Object.values(input.gear.worn).includes(kept.itemID) ? 'worn' : 'ready',
  };
}

function calculateRank(item: Pick<OwnedItem, 'state'>) {
  return item.state === 'worn' ? 0 : 1;
}
