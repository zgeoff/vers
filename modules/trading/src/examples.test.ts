import { expect, test } from 'bun:test';
import { contract } from '@vers/trading-contract';
import { examples } from './examples';

test('it makes only calls that the contract has in its examples', () => {
  const called = examples.flatMap((example) =>
    example.steps.flatMap((step) => (step.kind === 'call' ? [step.name] : [])),
  );

  expect(called).not.toHaveLength(0);
  expect(Object.keys(contract)).toStrictEqual(expect.arrayContaining(called));
});
