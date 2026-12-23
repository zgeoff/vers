import { expect, test } from 'bun:test';
import { createFastClock } from './create-fast-clock';

test('it moves by the last jump, once', () => {
  const clock = createFastClock();

  clock.jump(1000);
  clock.jump(5000);

  expect([clock.now(), clock.now()]).toStrictEqual([5000, 5000]);
});

test('it holds a wait for a frame until the clock is next read', async () => {
  const clock = createFastClock();
  let isFrameStarted = false;

  const waitForStart = async (): Promise<void> => {
    await clock.waitForFrame();

    isFrameStarted = true;
  };

  const waiting = waitForStart();

  await Promise.resolve();

  expect(isFrameStarted).toBeFalse();

  clock.now();

  await waiting;

  expect(isFrameStarted).toBeTrue();
});
