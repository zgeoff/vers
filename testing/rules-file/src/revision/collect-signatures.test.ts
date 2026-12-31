import { expect, test } from 'bun:test';
import { collectSignatures } from './collect-signatures';

test('it lists Rules and the types that its functions name, and no others', () => {
  const source = `import type { Json } from './json';

export interface Rules {
  // plays one entry
  readonly play: (input: PlayInput) => Json;
}

export type PlayInput = {
  readonly id: EntryID;
};

type EntryID = string;

export interface Unnamed {
  readonly id: string;
}
`;

  expect(collectSignatures(source)).toStrictEqual([
    'export interface Rules { readonly play: (input: PlayInput) => Json; }',
    'export type PlayInput = { readonly id: EntryID; };',
    'type EntryID = string;',
  ]);
});

test('it finds the functions of the rules file', async () => {
  const source = await Bun.file(
    new URL('../../../../modules/rules/src/types.ts', import.meta.url),
  ).text();

  const [rules, ...named] = collectSignatures(source);

  expect(rules).toContain('readonly applyEntry: (input: ApplyInput,');
  expect(named).toContainEqual(expect.stringContaining('interface ApplyInput'));
});
