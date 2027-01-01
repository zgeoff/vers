import { expect, onTestFinished, test } from 'bun:test';
import { buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { buildUpgradedContent } from './build-upgraded-content';
import { gameShape } from './index';

// the content as the format before this one published it, with a factor that doubles each enemy
function setupTest() {
  const content = buildContent();
  const { avatar: _, ...rest } = content;
  const { growthPercent: _growth, ...tuning } = content.encounter.tuning;

  const published = {
    ...rest,
    encounter: {
      ...content.encounter,
      archetypes: content.encounter.archetypes.map((enemy) => ({
        ...enemy,
        baseLife: 30,
        baseXP: 10,
        skills: [{ id: 'weapon', damageMilli: 15_000, attackMs: 1000 }],
      })),
      tuning: { ...tuning, difficultyScalingFactor: 2 },
    },
    gear: {
      ...content.gear,
      skills: [{ id: 'weapon', title: 'Swing', damageMilli: 15_000, attackMs: 1250 }],
    },
  };

  return { content, published };
}

test('it keeps each fight as it was, with the one hit as both ends of its range', () => {
  const ctx = setupTest();
  const content = ctx.content;

  expect(buildUpgradedContent(ctx.published)).toStrictEqual({
    ...ctx.published,
    avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
    encounter: {
      ...content.encounter,
      archetypes: content.encounter.archetypes.map((enemy) => ({
        ...enemy,
        baseLife: 60,
        baseXP: 20,
        skills: [{ id: 'weapon', leastMilli: 30_000, mostMilli: 30_000, attackMs: 1000 }],
      })),
      tuning: { ...content.encounter.tuning, growthPercent: 100 },
    },
    gear: {
      ...content.gear,
      skills: [
        { id: 'weapon', title: 'Swing', leastMilli: 15_000, mostMilli: 15_000, attackMs: 1250 },
      ],
    },
  });
});

test('it titles the life of the avatar when the content gives life nowhere else', () => {
  const ctx = setupTest();

  expect(buildUpgradedContent({ ...ctx.published, stats: [] })).toStrictEqual({
    ...buildUpgradedContent(ctx.published),
    stats: [{ name: 'fight/life', title: 'life', unit: 'points' }],
  });
});

test('it keeps content that gives its avatar lines', () => {
  const ctx = setupTest();
  const content = { ...ctx.content, avatar: { lines: [] } };

  expect(buildUpgradedContent(content)).toStrictEqual(content);
});

test('it gives the content that the wipe-9 migration writes', () => {
  const ctx = setupTest();
  const engine = openBunEngine(':memory:');

  onTestFinished(engine.close);
  openFile(engine, { ...gameShape, migrations: gameShape.migrations.slice(0, 13) });

  engine.all("INSERT INTO play_rules_files VALUES ('hash', 'source')", []);
  engine.all("INSERT INTO play_contents VALUES ('1', ?)", [JSON.stringify(ctx.published)]);
  engine.all("INSERT INTO play_rules_versions VALUES (1, 'hash', '1', 1, 7, 10, NULL)", []);

  openFile(engine, gameShape);

  const [row] = engine.all("SELECT document FROM play_contents WHERE version = '2'", []);
  const written: unknown = JSON.parse(String(row?.['document']));

  expect(written).toStrictEqual({ ...buildUpgradedContent(ctx.published), contentVersion: '2' });
});
