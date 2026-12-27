import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { buildEntries } from './build-entries';
import { pickStagePay } from './pick-stage-pay';

test('it documents every entry and shared pay rule exactly once', () => {
  const doc = readFileSync(
    new URL('../../../../../docs/architecture/game/avatar-rules.md', import.meta.url),
    'utf8',
  );

  const titles = Array.from(
    doc.matchAll(/^## (?<section>.+)$/gmu),
    (match) => match.groups?.['section'] ?? '',
  );

  expect(titles.toSorted()).toStrictEqual(
    [...Object.keys(buildEntries()), pickStagePay.name].toSorted(),
  );
});
