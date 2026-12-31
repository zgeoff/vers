import { expect, test } from 'bun:test';
import { checkSignatures } from './check-signatures';

function setupTest() {
  return {
    before: 'export interface Rules {\n  readonly play: (id: string) => string;\n}\n',
    after: 'export interface Rules {\n  readonly play: (id: number) => string;\n}\n',
  };
}

test('it refuses a changed function under the same app number', () => {
  const ctx = setupTest();

  expect(() => {
    checkSignatures(
      { source: ctx.before, lowestAppNumber: 2 },
      { source: ctx.after, lowestAppNumber: 2 },
    );
  }).toThrow('raise LOWEST_APP_NUMBER');
});

test('it takes a changed function with a higher app number', () => {
  const ctx = setupTest();

  expect(() => {
    checkSignatures(
      { source: ctx.before, lowestAppNumber: 2 },
      { source: ctx.after, lowestAppNumber: 3 },
    );
  }).not.toThrow();
});

test('it takes a change of a comment under the same app number', () => {
  const ctx = setupTest();
  const source = `// plays\n${ctx.before.replace('  readonly', '  // plays one\n  readonly')}`;

  expect(() => {
    checkSignatures({ source: ctx.before, lowestAppNumber: 2 }, { source, lowestAppNumber: 2 });
  }).not.toThrow();
});
