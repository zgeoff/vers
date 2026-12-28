import { expect, test } from 'bun:test';
import { createVisits } from './create-visits';

test('it keeps abandoned visits at capacity through disposal and stops them once', async () => {
  let now = 0;
  let stopped = 0;
  const gate = Promise.withResolvers<void>();

  const visits = createVisits(
    () =>
      Promise.resolve({
        stop: async () => {
          stopped++;

          await gate.promise;
        },
      }),
    () => now,
  );

  const entries = await Promise.all(Array.from({ length: 4 }, () => visits.open()));

  expect(entries.every(Boolean)).toBe(true);

  const attempt1 = await visits.open();

  expect(attempt1).toBeNull();

  now = 900_000;

  const sweep = visits.sweep();

  const attempt2 = await visits.open();

  expect(attempt2).toBeNull();

  gate.resolve();

  await Promise.all([sweep, visits.close()]);

  expect(stopped).toBe(4);
});

test('it releases failed and late starts without serving the visit', async () => {
  let now = 0;
  let stopped = 0;

  const visits = createVisits(
    () => {
      if (now === 0) {
        return Promise.reject(new Error('setup failed'));
      }

      now += 30_001;

      return Promise.resolve({
        stop: () => {
          stopped++;

          return Promise.resolve();
        },
      });
    },
    () => now,
  );

  const attempt3 = await visits.open();

  expect(attempt3).toBeNull();

  now++;

  for (let index = 0; index < 5; index++) {
    const attempt4 = await visits.open();

    expect(attempt4).toBeNull();
  }

  expect(stopped).toBe(5);
});

test('it reclaims unused visits even after teardown rejects', async () => {
  let now = 0;

  const visits = createVisits(
    () => Promise.resolve({ stop: () => Promise.reject(new Error('cleanup')) }),
    () => now,
  );

  for (let index = 0; index < 4; index++) {
    const entry = await visits.open();

    expect(entry).not.toBeNull();
  }

  now = 60_001;

  await visits.sweep();

  const replacement = await visits.open();

  expect(replacement).not.toBeNull();
});

test('it renews successful bound activity but background reads cannot keep a visit alive', async () => {
  let now = 0;

  const visits = createVisits(
    () => Promise.resolve({ stop: () => Promise.resolve() }),
    () => now,
  );

  const visit = await visits.open();

  if (!visit) {
    throw new Error('Expected visit');
  }

  const id = visit.id;
  const key = visit.key;

  expect(visits.renew(id, key)).toBe(true);

  now = 899_999;

  expect(visits.renew(id, key)).toBe(true);

  now = 900_001;

  expect(visits.read(id, key)).not.toBeNull();
  expect(visits.renew(id, 'wrong')).toBe(false);

  now = 1_799_999;

  expect(visits.read(id, key)).toBeNull();
  expect(visits.renew(id, key)).toBe(false);

  await visits.sweep();
});
