import { expect, test } from 'bun:test';
import { createCopy } from './create-copy';

test('it tells the game once that a newer build is here', () => {
  const copy = createCopy();
  const heard: Array<unknown> = [];

  copy.subscribe(() => {
    heard.push(copy.read());
  });

  copy.write(false);
  copy.write(true);
  copy.write(true);

  expect(heard).toStrictEqual([{ isSaved: true, hasUpdate: true }]);
});

test('it tells nobody who has left', () => {
  const copy = createCopy();
  const heard: Array<unknown> = [];

  const leave = copy.subscribe(() => {
    heard.push(copy.read());
  });

  leave();

  copy.write(true);

  expect(heard).toBeEmpty();
});
