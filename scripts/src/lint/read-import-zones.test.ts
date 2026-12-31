import { expect, test } from 'bun:test';
import { readImportZones } from './read-import-zones';

test('it names every import rule once', () => {
  const shipped = readImportZones();

  const rules = [
    ...shipped.zones.edges,
    ...shipped.zones.modules,
    ...shipped.zones.unzoned,
    ...shipped.zones.unresolved,
  ];

  expect(shipped.names).toHaveLength(rules.length);
  expect(new Set(shipped.names).size).toBe(rules.length);
});
