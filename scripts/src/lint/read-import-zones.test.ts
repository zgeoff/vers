import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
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

test('it holds the same core as walls.json, so a module left out of both is a feature', () => {
  const shipped = readImportZones();
  const path = join(resolve(import.meta.dir, '../../..'), 'walls.json');

  const walls = z
    .object({ core: z.array(z.string()) })
    .parse(JSON.parse(readFileSync(path, 'utf8')));

  const core = `modules/{${walls.core.map((folder) => folder.replace('modules/', '')).join(',')}}`;

  const feature = shipped.zones.edges.find(
    (edge) => edge.name === 'A feature imports only the kit, items and libs',
  );

  expect({ zone: shipped.zones.zones['core'], ignored: feature?.['ignore'] }).toStrictEqual({
    zone: [core, `${core}/**`],
    ignored: [`${core}/**`, 'modules/effect-*/**'],
  });
});
