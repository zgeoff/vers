import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { createLocalSave } from './create-local-save';

function setupTest() {
  const asked: Array<string> = [];
  const limits: Array<() => void> = [];

  return {
    asked,
    fireLimit: () => {
      limits.at(-1)?.();
    },
    parts: {
      clock: {
        schedule: (fire: () => void) => {
          limits.push(fire);

          return () => {};
        },
      },
      sendAll: () => {
        asked.push('send');

        return Promise.resolve({ kind: 'sent' });
      },
      readFeatures: () => {
        asked.push('features');

        return Promise.resolve(new Uint8Array([1]));
      },
      makeCopy: (features: Uint8Array) => {
        asked.push('game');

        return Promise.resolve(new Blob([`game with features ${features.join(',')}`]));
      },
      loadSave: () => Promise.resolve(null),
    },
  };
}

test('it sends every fight, then copies the features before the game', async () => {
  const ctx = setupTest();
  const save = createLocalSave(ctx.parts);

  const answer = await save.download();

  invariant(answer.kind === 'ready');

  // two blobs count as equal in Bun whatever they hold
  const text = await answer.file.text();

  expect(text).toBe('game with features 1');
  expect(ctx.asked).toStrictEqual(['send', 'features', 'game']);
});

test('it gives no file when the game did not confirm every fight', async () => {
  const ctx = setupTest();

  const save = createLocalSave({
    ...ctx.parts,
    sendAll: () => Promise.resolve({ kind: 'no-answer' }),
  });

  const answer = await save.download();

  expect(answer).toStrictEqual({ kind: 'refused' });
  expect(ctx.asked).toBeEmpty();
});

test('it gives no file once the copy takes too long', async () => {
  const ctx = setupTest();

  const save = createLocalSave({
    ...ctx.parts,
    makeCopy: () => new Promise(() => {}),
  });

  const asked = save.download();

  ctx.fireLimit();

  const answer = await asked;

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it gives no file when the copy fails', async () => {
  const ctx = setupTest();

  const save = createLocalSave({
    ...ctx.parts,
    makeCopy: () => Promise.reject(new Error('The storage is full')),
  });

  const answer = await save.download();

  expect(answer).toStrictEqual({ kind: 'refused' });
});

test('it refuses a load that got no answer', async () => {
  const ctx = setupTest();
  const save = createLocalSave(ctx.parts);

  const answer = await save.load(new Blob(['save']));

  expect(answer).toStrictEqual({
    kind: 'refused',
    why: 'cannot-open',
  });
});
