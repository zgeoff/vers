// a rarity that isn't here sells at the price of its class
const multiples: ReadonlyMap<string, number> = new Map([
  ['magic', 2],
  ['rare', 5],
]);

interface PricedItem {
  readonly class: string;
  readonly rarity: string;
}

// The price that the shop pays for an item, or undefined when it doesn't buy the item's class.
export function pickPrice(
  prices: ReadonlyMap<string, number>,
  item: PricedItem,
): number | undefined {
  const price = prices.get(item.class);

  return price === undefined ? undefined : price * (multiples.get(item.rarity) ?? 1);
}
