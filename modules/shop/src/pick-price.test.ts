import { expect, test } from 'bun:test';
import { pickPrice } from './pick-price';

test.each([
  { rarity: 'common', class: 'sword', price: 20 },
  { rarity: 'magic', class: 'sword', price: 40 },
  { rarity: 'rare', class: 'sword', price: 100 },
  { rarity: 'unheard-of', class: 'sword', price: 20 },
  { rarity: 'rare', class: 'constructor', price: undefined },
])('it prices a $rarity $class at $price', (row) => {
  const price = pickPrice(new Map([['sword', 20]]), { class: row.class, rarity: row.rarity });

  expect(price).toBe(row.price);
});
