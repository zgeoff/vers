import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFeatures } from './read-features';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'read-features-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const writeModule = (name: string, manifest: object, source: string) => {
    const folder = join(root, 'modules', name);

    mkdirSync(join(folder, 'src'), { recursive: true });
    writeFileSync(join(folder, 'package.json'), JSON.stringify(manifest));
    writeFileSync(join(folder, 'src/index.ts'), source);

    return folder;
  };

  return { writeModule };
}

test.each([
  { manifest: { name: '@vers/stall' }, kind: 'solo' },
  { manifest: { name: '@vers/stall', tags: ['online'] }, kind: 'online' },
] as const)('it reads a feature with the manifest $manifest as $kind', async (row) => {
  const ctx = setupTest();

  const folder = ctx.writeModule(
    'stall',
    row.manifest,
    "export function createStall() { return { id: 'stall' }; }",
  );

  const inventory = await readFeatures([folder]);

  expect(inventory).toStrictEqual({
    features: [{ name: 'stall', kind: row.kind, exports: 1, figures: [], stats: [] }],
    faucets: { stall: [] },
    effects: [],
  });
});

test('it refuses a module that is neither a feature nor listed as core', async () => {
  const ctx = setupTest();
  const folder = ctx.writeModule('worldmap', { name: '@vers/worldmap' }, 'export {};');
  const reading = readFeatures([folder]);

  await expect(reading).rejects.toThrow(/createWorldmap .* under core in walls\.json/u);
});
