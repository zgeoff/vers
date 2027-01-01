import { expect, test } from 'bun:test';
import { formatUnfinishedSeed } from './format-unfinished-seed';

test('it says why the seed stopped, and the command that deletes the account it left', () => {
  const message = formatUnfinishedSeed({
    email: 'heron@qa.versidle.com',
    origin: 'http://localhost:4100',
    reason: 'Too Many Requests',
  });

  expect(message).toBe(
    'Too Many Requests\nheron@qa.versidle.com exists, and may have no avatar; before you seed it again, run qa:reset --origin http://localhost:4100 --user heron@qa.versidle.com --all',
  );
});
