import { expect, test } from 'bun:test';
import { buildManifest } from './build-manifest';

test('it lists a wanted package in order, and drops a workspace package that is gone', () => {
  const source = `{
  "name": "@vers/features",
  "dependencies": {
    "@vers/feature": "workspace:*",
    "@vers/shop": "workspace:*",
    "zod": "catalog:"
  }
}
`;

  const built = buildManifest(source, ['@vers/quests'], new Set(['@vers/feature']));

  expect(built).toBe(`{
  "name": "@vers/features",
  "dependencies": {
    "@vers/feature": "workspace:*",
    "@vers/quests": "workspace:*",
    "zod": "catalog:"
  }
}
`);
});

test('it leaves a manifest that needs no entry as it is', () => {
  const source = '{\n  "name": "@vers/rules"\n}\n';

  expect(buildManifest(source, [], new Set())).toBe(source);
});

test.each([
  ['another version of a wanted package', '{"dependencies":{"@vers/shop":"workspace:^"}}'],
  ['a wanted package in another section', '{"devDependencies":{"@vers/shop":"workspace:*"}}'],
  ['dependencies out of order', '{"dependencies":{"zod":"catalog:","@vers/stats":"catalog:"}}'],
  ['a layout it would change', '{ "name": "@vers/rules" }'],
])('it refuses %s', (_, source) => {
  expect(buildManifest(source, ['@vers/shop'], new Set(['@vers/shop']))).toBeNull();
});
