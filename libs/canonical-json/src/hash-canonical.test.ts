import { expect, test } from 'bun:test';
import { hashCanonical } from './index';

test('it hashes number-like keys in lexical order', () => {
  expect(hashCanonical('fact', { 2: 'b', 10: 'a' })).toBe(
    '2b08b81d25891d6273a495f64bf07b63aea70afcb656f40b335d7bd35549f7c4',
  );
});

test('it names a crafted item from the burnt sword', () => {
  expect(hashCanonical('crafted-item', { madeFrom: [`${'a'.repeat(64)}:0:rusty-sword`] })).toBe(
    'e9d1cd37b4763adacf1397e1c65a0cfdf4a1584155eb74d0ba0ceb5c8aae725f',
  );
});

test('it binds the craft revision to the items document', () => {
  expect(hashCanonical('item-content', { bases: [], crafts: [], affixes: [] })).toBe(
    'a67cb1fda31580bc7c687d3358a0ed2663268aaa1f19a582aa536f99cc2fc601',
  );
});

test('it hashes the domain exactly as supplied', () => {
  expect(hashCanonical('Fact', null)).toBe(
    '6b7bdbb003cf41034ebcf250820f0cb6e9035b5b7de7324d205a0a768e8b3085',
  );
});

test('it refuses malformed Unicode in the hash domain', () => {
  expect(() => hashCanonical('\uD800', null)).toThrow();
});
