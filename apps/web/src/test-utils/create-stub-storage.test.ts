import { expect, test } from 'bun:test';
import { createStubStorage } from './create-stub-storage';

test('it keeps a value until it is removed', () => {
  const storage = createStubStorage();
  const before = storage.getItem('bird');

  storage.setItem('bird', 'heron');

  const during = storage.getItem('bird');

  storage.removeItem('bird');

  expect([before, during, storage.getItem('bird')]).toStrictEqual([null, 'heron', null]);
});
