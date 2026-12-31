import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { Glob } from 'bun';
import { styledSources } from './styled-sources';

test('it holds the source of every shared package that declares the style system', async () => {
  const root = resolve(import.meta.dir, '../../..');

  const paths = [...new Glob('{libs,modules}/**/package.json').scanSync({ cwd: root })].filter(
    (path) => !path.includes('node_modules'),
  );

  const manifests = await Promise.all(
    paths.map(async (path) => ({ path, text: await Bun.file(resolve(root, path)).text() })),
  );

  const sources = manifests
    .filter((manifest) => manifest.text.includes('"@vers/styled-system": "workspace'))
    .map((manifest) => `../../${manifest.path.replace('package.json', 'src/**/*.{ts,tsx}')}`);

  expect(sources).toContain('../../modules/game-client/src/**/*.{ts,tsx}');
  expect(styledSources).toIncludeAllMembers(sources);
});
