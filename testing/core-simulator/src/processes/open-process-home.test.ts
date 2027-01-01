import { expect, onTestFinished, test } from 'bun:test';
import { setImmediate } from 'node:timers/promises';
import { createClock } from '../create-clock';
import { openProcessHome } from './open-process-home';

test('it holds the clock until a process has acted on its timer', async () => {
  const place = await openProcessHome(5);

  onTestFinished(() => place.stop());

  const clock = createClock(0, place.clock);
  const fired: Array<number> = [];

  // the process asks for its next timer a few turns after the clock sent it this one
  const act = async () => {
    await setImmediate();
    await setImmediate();
    await setImmediate();

    clock.schedule(() => {
      fired.push(clock.now());
    }, 10);
  };

  clock.schedule(() => {
    place.home.track(act());
  }, 10);

  await clock.advance(100);

  expect(fired).toStrictEqual([20]);
});
