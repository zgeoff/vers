import { expect, onTestFinished, test } from 'bun:test';
import { buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { buildUpgradedContent } from './build-upgraded-content';
import { gameShape } from './index';

test('it gives content published before gear the gear of this format', () => {
  const { gear: _, ...published } = buildContent();

  expect(buildUpgradedContent(published)).toStrictEqual(buildContent());
});

test('it keeps the gear of content that has some', () => {
  const content = buildContent();
  const gear = { ...content.gear, skills: content.gear.skills.slice(0, 1) };

  expect(buildUpgradedContent({ ...content, gear })).toStrictEqual({ ...content, gear });
});

test('it gives the content that the wipe-5 migration writes', () => {
  const engine = openBunEngine(':memory:');

  onTestFinished(engine.close);
  openFile(engine, { ...gameShape, migrations: gameShape.migrations.slice(0, 9) });

  const { gear: _, ...published } = buildContent();

  engine.all("INSERT INTO play_rules_files VALUES ('hash', 'source')", []);
  engine.all("INSERT INTO play_contents VALUES ('1', ?)", [JSON.stringify(published)]);
  engine.all("INSERT INTO play_rules_versions VALUES (1, 'hash', '1', 1, 4, 10, NULL)", []);

  openFile(engine, gameShape);

  const [row] = engine.all("SELECT document FROM play_contents WHERE version = '2'", []);
  const written: unknown = JSON.parse(String(row?.['document']));

  expect(written).toStrictEqual({ ...buildUpgradedContent(published), contentVersion: '2' });
});
