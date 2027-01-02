import { expect, test } from 'bun:test';
import { createSettingsStorage } from './create-settings-storage';

function setupTest() {
  const written: Array<unknown> = [];

  const storage = createSettingsStorage({ sound: 'off', avatar: 'sage' }, (key, value) => {
    if (value === 'too long') {
      return Promise.reject(new Error('The disk is full'));
    }

    written.push([key, value]);

    return Promise.resolve();
  });

  return { written, storage };
}

test('it answers at once, and sends each change in its order', async () => {
  const ctx = setupTest();

  ctx.storage.setItem('avatar', 'rowan');
  ctx.storage.removeItem('sound');

  const now = ['avatar', 'sound', 'other'].map((key) => ctx.storage.getItem(key));

  await ctx.storage.flush();

  expect({ now, written: ctx.written }).toStrictEqual({
    now: ['rowan', null, null],
    written: [
      ['avatar', 'rowan'],
      ['sound', null],
    ],
  });
});

test('it sends nothing for a setting that stays the same', async () => {
  const ctx = setupTest();

  ctx.storage.setItem('avatar', 'sage');

  await ctx.storage.flush();

  expect(ctx.written).toStrictEqual([]);
});

test('it sends a later change after one that failed', async () => {
  const ctx = setupTest();

  ctx.storage.setItem('sound', 'too long');
  ctx.storage.setItem('avatar', 'rowan');

  await ctx.storage.flush();

  expect(ctx.written).toStrictEqual([['avatar', 'rowan']]);
});
