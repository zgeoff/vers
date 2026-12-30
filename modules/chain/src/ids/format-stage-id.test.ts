import { expect, test } from 'bun:test';
import { buildChain } from '../fixtures/build-chain';
import { formatDroppedItemID } from './format-dropped-item-id';
import { formatFactID } from './format-fact-id';
import { formatStageID } from './format-stage-id';

test('#formatFactID joins the revealed node kind and node ID', () => {
  const chain = buildChain();

  expect(formatFactID(chain.fact.kind, chain.fact.id)).toBe(chain.opening.facts[0].id);
});

test('#formatStageID names the stage from the start and stage numbers in order', () => {
  expect(formatStageID('0_1', 32, 2)).toBe('0_1:32:2');
});

test('#formatDroppedItemID names the item from the closing entry and its drop number', () => {
  const entryID = 'a'.repeat(64);

  expect(formatDroppedItemID(entryID, 0, 'rusty-sword')).toBe(`${entryID}:0:rusty-sword`);
});

test.each(['', 'a:b', 'a|b', 'a/b'])('#formatFactID rejects an ambiguous part (%s)', (id) => {
  expect(() => formatFactID('node', id)).toThrow();
});

test.each([-1, 0.1, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  '#formatStageID rejects an invalid start number (%p)',
  (number) => {
    expect(() => formatStageID('0_0', number, 0)).toThrow();
  },
);

test('#formatDroppedItemID rejects a base containing a colon', () => {
  expect(() => formatDroppedItemID('a'.repeat(64), 1, 'a:b')).toThrow();
});
