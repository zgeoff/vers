import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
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

// Everything that the player owns, as this avatar can use it: what it wears first, then the rarest.
// With no list from the game, it gives what the device keeps for the avatar, by the slot it fits.
export function collectOwnedItems(input: OwnedInput): ReadonlyArray<OwnedItem> {
  const worn = new Set(Object.values(input.gear.worn));
  const ready = new Set(input.gear.ready.map((item) => item.itemID));

  if (!input.rows) {
    return input.gear.ready
      .map((item) => ({
        id: item.itemID,
        name: input.slots.find((slot) => slot.takes.includes(item.class))?.title ?? item.class,
        lines: item.lines.map((line) => ({
          id: line.stat,
          text: formatLine(line, input.words.stats),
        })),
        class: item.class,
        state: worn.has(item.itemID) ? ('worn' as const) : ('ready' as const),
      }))
      .toSorted((left, right) => calculateRank(left) - calculateRank(right));
  }

  const rarities = input.words.titles
    .filter((title) => title.kind === 'rarity')
    .map((title) => title.name);

  return input.rows
    .map((row) => {
      const words = buildItemWords(row.item, input.words);

      return {
        rarity: rarities.indexOf(row.item.rarity),
        shown: {
          id: words.id,
          name: words.name,
          lines: words.lines,
          class: row.item.class,
          state: pickState(row, worn, ready),
        },
      };
    })
    .toSorted(
      (left, right) =>
        calculateRank(left.shown) - calculateRank(right.shown) ||
        right.rarity - left.rarity ||
        left.shown.name.localeCompare(right.shown.name, 'en'),
    )
    .map((item) => item.shown);
}

function calculateRank(item: Pick<OwnedItem, 'state'>) {
  return item.state === 'worn' ? 0 : 1;
}

function pickState(
  row: OwnedRow,
  worn: ReadonlySet<string>,
  ready: ReadonlySet<string>,
): OwnedItem['state'] {
  if (worn.has(row.item.id)) {
    return 'worn';
  }

  if (ready.has(row.item.id)) {
    return 'ready';
  }

  return row.kind === 'held' ? 'in-use' : 'free';
}
