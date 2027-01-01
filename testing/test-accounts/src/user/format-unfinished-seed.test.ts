import { expect, test } from 'bun:test';
import { formatUnfinishedSeed } from './format-unfinished-seed';

test('it says why the seed stopped, and how to delete the account that it left', () => {
  expect(formatUnfinishedSeed('heron@qa.versidle.com', 'Too Many Requests')).toBe(
    'Too Many Requests\nheron@qa.versidle.com exists, and may have no avatar; delete it with qa:reset --all before you seed it again',
  );
});
