import { expect, onTestFinished, test } from 'bun:test';
import { buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { buildUpgradedContent } from './build-upgraded-content';
import { gameShape } from './index';

test('it gives the slots of the format before this one a title, the classes they take and what counts while they are empty', () => {
  const content = buildContent();

  const published = {
    ...content,
    gear: {
      slots: [
        { class: 'sword', slot: 'weapon' },
        { class: 'body-armour', slot: 'body-armour' },
      ],
      startingWeapon: [{ stat: 'fight/damage', amount: 1000 }],
      skills: content.gear.skills,
    },
  };

  expect(buildUpgradedContent(published)).toStrictEqual(content);
});

test('it gives no slot to content that has nothing for it', () => {
  const content = buildContent();

  const gear = {
    slots: [{ class: 'sword', slot: 'weapon' }],
    startingWeapon: [],
    skills: [],
  };

  expect(buildUpgradedContent({ ...content, gear })).toStrictEqual({
    ...content,
    gear: {
      slots: [{ id: 'weapon', title: 'Weapon', takes: ['sword'], emptyLines: [] }],
      skills: [],
    },
  });
});

test('it keeps content that names its slots', () => {
  const content = buildContent();
  const gear = { ...content.gear, slots: content.gear.slots.slice(0, 1) };

  expect(buildUpgradedContent({ ...content, gear })).toStrictEqual({ ...content, gear });
});

test('it gives the content that the wipe-7 migration writes', () => {
  const engine = openBunEngine(':memory:');

  onTestFinished(engine.close);
  openFile(engine, { ...gameShape, migrations: gameShape.migrations.slice(0, 11) });

  const published = {
    ...buildContent(),
    gear: {
      slots: [
        { class: 'sword', slot: 'weapon' },
        { class: 'body-armour', slot: 'body-armour' },
      ],
      startingWeapon: [{ stat: 'fight/damage', amount: 1000 }],
      skills: [],
    },
  };

  engine.all("INSERT INTO play_rules_files VALUES ('hash', 'source')", []);
  engine.all("INSERT INTO play_contents VALUES ('1', ?)", [JSON.stringify(published)]);
  engine.all("INSERT INTO play_rules_versions VALUES (1, 'hash', '1', 1, 6, 10, NULL)", []);

  openFile(engine, gameShape);

  const [row] = engine.all("SELECT document FROM play_contents WHERE version = '2'", []);
  const written: unknown = JSON.parse(String(row?.['document']));

  expect(written).toStrictEqual({ ...buildUpgradedContent(published), contentVersion: '2' });
});
