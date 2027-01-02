import { expect, test } from 'bun:test';
import path from 'node:path';
import { planEnvWrites } from './plan-env-writes';

test('it resolves each entry targetPath against the repo root', () => {
  const manifest = [
    { itemTitle: 'ITEM_ONE', targetPath: 'apps/web/.env.local', vault: 'vers-ci' as const },
    { itemTitle: 'ITEM_TWO', targetPath: 'apps/web/.env.e2e', vault: 'vers-ci' as const },
  ];

  expect(planEnvWrites(manifest, '/repo')).toStrictEqual([
    {
      filePath: path.join('/repo', 'apps/web/.env.local'),
      itemTitle: 'ITEM_ONE',
      vault: 'vers-ci',
    },
    {
      filePath: path.join('/repo', 'apps/web/.env.e2e'),
      itemTitle: 'ITEM_TWO',
      vault: 'vers-ci',
    },
  ]);
});

test('it returns an empty plan for an empty manifest', () => {
  expect(planEnvWrites([], '/repo')).toStrictEqual([]);
});
