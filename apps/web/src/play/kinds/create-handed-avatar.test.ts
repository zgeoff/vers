import { expect, test } from 'bun:test';
import { createStubStorage } from '../../test-utils/create-stub-storage';
import { createHandedAvatar } from './create-handed-avatar';

test('it hands a form over once', () => {
  const handed = createHandedAvatar(createStubStorage(), { now: () => 1000 });

  handed.write({ name: 'Egret', way: 'offline' });

  const answers = [handed.take(), handed.take()];

  expect(answers).toStrictEqual([{ name: 'Egret', way: 'offline' }, null]);
});

test('it drops a form that the player left ten minutes ago', () => {
  let nowMs = 1000;
  const handed = createHandedAvatar(createStubStorage(), { now: () => nowMs });

  handed.write({ name: 'Heron', way: 'trade' });

  nowMs += 600_000;

  expect(handed.take()).toBeNull();
});
