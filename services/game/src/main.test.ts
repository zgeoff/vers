import { expect, test } from 'bun:test';
import { buildContentSchema } from '@vers/rules/content';
import { resolveEffectStats } from '@vers/rules/workshop';
import { image } from '../tmp/image';
import { faucets } from './faucets.generated';

test('it ships content that fits its effects and holds what each feature pays out', () => {
  const paid = Object.values(faucets).flatMap((rows) => rows.map((row) => row.name));
  const schema = buildContentSchema(resolveEffectStats(), [], { faucets: paid });

  expect(schema.safeParse(image.content, { jitless: true }).error).toBeUndefined();
});
