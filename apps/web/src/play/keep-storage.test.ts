import { expect, mock, test } from 'bun:test';
import { keepStorage } from './keep-storage';

test.each([
  { agrees: true, answer: 'kept' },
  { agrees: false, answer: 'best-effort' },
] as const)('it says $answer when the browser answers $agrees', async (row) => {
  const answer = await keepStorage({
    persisted: () => Promise.resolve(false),
    persist: () => Promise.resolve(row.agrees),
  });

  expect(answer).toBe(row.answer);
});

test('it asks nothing of a browser that has agreed before', async () => {
  const persist = mock(() => Promise.resolve(false));

  const answer = await keepStorage({ persisted: () => Promise.resolve(true), persist });

  expect(answer).toBe('kept');
  expect(persist).not.toHaveBeenCalled();
});

test('it says that a browser with no such question offers nothing', async () => {
  const answer = await keepStorage(undefined);

  expect(answer).toBe('not-offered');
});

test('it says that a browser that fails to answer offers nothing', async () => {
  const answer = await keepStorage({
    persisted: () => Promise.reject(new Error('no such call')),
    persist: () => Promise.resolve(true),
  });

  expect(answer).toBe('not-offered');
});
