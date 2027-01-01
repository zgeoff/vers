interface PricedItem {
  readonly class: string;
  readonly rarity: string;
}

const multiples: ReadonlyMap<string, number> = new Map([
  ['magic', 2],
  ['rare', 5],
]);

export function pickPrice(
  prices: ReadonlyMap<string, number>,
  item: PricedItem,
): number | undefined {
  const price = prices.get(item.class);

  return price === undefined ? undefined : price * (multiples.get(item.rarity) ?? 1);
}
