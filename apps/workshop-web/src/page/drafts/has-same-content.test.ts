import { expect, test } from 'bun:test';
import { hasSameContent } from './has-same-content';

test('it ignores the version and the order of the fields', () => {
  expect(
    hasSameContent(
      { contentVersion: '1', items: [], drops: [{ enemy: 'wolf', gives: [] }] },
      { drops: [{ gives: [], enemy: 'wolf' }], items: [], contentVersion: '2' },
    ),
  ).toBeTrue();
});

test('it sees one changed number', () => {
  expect(
    hasSameContent(
      { contentVersion: '1', wolf: { baseLife: 10 } },
      { contentVersion: '1', wolf: { baseLife: 11 } },
    ),
  ).toBeFalse();
});
