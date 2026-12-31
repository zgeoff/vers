import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { $ } from 'bun';
import { styledSources } from './styled-sources';

test('it holds the source of every shared package that declares the style system', async () => {
  const manifests =
    await $`git grep -l '"@vers/styled-system": "workspace' -- ../../libs ../../modules`
      .cwd(resolve(import.meta.dir, '..'))
      .text();

  const sources = manifests
    .trim()
    .split('\n')
    .map((path) => path.replace('package.json', 'src/**/*.{ts,tsx}'));

  expect(styledSources).toIncludeAllMembers(sources);
});
