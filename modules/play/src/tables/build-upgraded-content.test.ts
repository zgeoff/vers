import { expect, test } from 'bun:test';
import { buildContentSchema } from '@vers/rules/content';
import { buildContent } from '@vers/rules/fixtures';
import { resolveEffectStats } from '@vers/rules/workshop';
import { buildUpgradedContent } from './build-upgraded-content';

test('it gives content published before gear what the rules of this format need', () => {
  const schema = buildContentSchema(resolveEffectStats(), []);
  const { gear: _, ...published } = buildContent();
  const upgraded = buildUpgradedContent(published);

  expect(schema.safeParse(upgraded, { jitless: true }).success).toBeTrue();
});

test('it keeps the gear of content that has some', () => {
  const content = buildContent();
  const gear = { ...content.gear, skills: content.gear.skills.slice(0, 1) };

  expect(buildUpgradedContent({ ...content, gear })).toStrictEqual({ ...content, gear });
});
