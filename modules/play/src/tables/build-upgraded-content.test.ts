import { expect, onTestFinished, test } from 'bun:test';
import { buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { buildUpgradedContent } from './build-upgraded-content';
import { gameShape } from './index';

// the content as the format before this one published it
function setupTest() {
  const content = buildContent();
  const { stats: _, ...untitled } = content;

  const affixes = content.items.affixes.map((titled) => {
    const { title: _title, ...affix } = titled;

    return affix;
  });

  return { content, published: { ...untitled, items: { ...content.items, affixes } } };
}

test('it gives each affix a title, and each stat that the content gives', () => {
  const ctx = setupTest();

  expect(buildUpgradedContent(ctx.published)).toStrictEqual(ctx.content);
});

test('it titles no stat that the content never gives', () => {
  const ctx = setupTest();
  const published = ctx.published;
  const gear = { ...published.gear, slots: [] };
  const items = { ...published.items, affixes: [], bases: published.items.bases.slice(0, 1) };

  expect(buildUpgradedContent({ ...published, gear, items })).toStrictEqual({
    ...published,
    gear,
    items,
    stats: [{ name: 'fight/damage', title: 'damage', unit: 'points' }],
  });
});

test('it keeps content that titles its stats', () => {
  const ctx = setupTest();
  const stats = ctx.content.stats.map((stat) => ({ ...stat, title: 'other' }));

  expect(buildUpgradedContent({ ...ctx.content, stats })).toStrictEqual({ ...ctx.content, stats });
});

test('it gives the content that the wipe-8 migration writes', () => {
  const ctx = setupTest();
  const engine = openBunEngine(':memory:');

  onTestFinished(engine.close);
  openFile(engine, { ...gameShape, migrations: gameShape.migrations.slice(0, 12) });

  engine.all("INSERT INTO play_rules_files VALUES ('hash', 'source')", []);
  engine.all("INSERT INTO play_contents VALUES ('1', ?)", [JSON.stringify(ctx.published)]);
  engine.all("INSERT INTO play_rules_versions VALUES (1, 'hash', '1', 1, 7, 10, NULL)", []);

  openFile(engine, gameShape);

  const [row] = engine.all("SELECT document FROM play_contents WHERE version = '2'", []);
  const written: unknown = JSON.parse(String(row?.['document']));

  expect(written).toStrictEqual({ ...buildUpgradedContent(ctx.published), contentVersion: '2' });
});
