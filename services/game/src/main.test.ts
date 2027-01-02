import { expect, test } from 'bun:test';
import type { GameParts } from '@vers/play';
import { buildContentSchema } from '@vers/rules/content';
import { resolveEffectStats, soloFeatureNames } from '@vers/rules/tools';
import { image } from '../tmp/image';
import { faucets } from './faucets.generated';

test('it ships content that fits its effects and holds what each feature pays out', () => {
  const limits: GameParts['limits'] = faucets;
  const paid = Object.values(limits).flatMap((rows) => rows.map((row) => row.name));
  const schema = buildContentSchema(resolveEffectStats(), soloFeatureNames, { faucets: paid });

  expect(schema.safeParse(image.content, { jitless: true }).error).toBeUndefined();
});
