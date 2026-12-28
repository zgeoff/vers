import { expect, test } from 'bun:test';
import { createClock } from './create-clock';

test('it fires nested retries at their due times in registration order', () => {
  const clock = createClock(100);
  const seen: Array<[string, number]> = [];

  const record = (label: string) => () => {
    seen.push([label, clock.now()]);
  };

  clock.schedule(record('later'), 45);

  clock.schedule(() => {
    record('early')();

    clock.schedule(record('retry'), 30);
  }, 15);

  clock.jump(60);

  expect(seen).toStrictEqual([
    ['early', 115],
    ['later', 145],
    ['retry', 145],
  ]);

  expect(clock.now()).toBe(160);
});

test('it cancels one registration without losing another for the same function', () => {
  const clock = createClock(0);
  const seen: Array<number> = [];

  const fire = () => {
    seen.push(clock.now());
  };

  const cancel = clock.schedule(fire, 3);

  clock.schedule(fire, 7);

  cancel();

  clock.jump(6);

  expect(seen).toStrictEqual([]);

  clock.jump(1);

  expect(seen).toStrictEqual([7]);
});

test('it cancels old service callbacks while keeping the clock and replacement timers', () => {
  const clock = createClock(10);
  const old = clock.startTimers();
  const fired: Array<string> = [];

  old.schedule(() => {
    fired.push('old');
  }, 3);

  old.stop();

  old.schedule(() => {
    fired.push('late');
  }, 4);

  const current = clock.startTimers();

  current.schedule(() => {
    fired.push('current');
  }, 7);

  expect(old.advanceRetry()).toBe(false);
  expect(current.advanceRetry()).toBe(true);
  expect(clock.now()).toBe(17);
  expect(fired).toStrictEqual(['current']);
});

test('it runs retries scheduled after async work within the same time step', async () => {
  const clock = createClock(100);
  const timers = clock.startTimers();
  const seen: Array<number> = [];
  const pending: Array<Promise<void>> = [];

  const retry = async () => {
    await Promise.resolve();
    await Promise.resolve();

    seen.push(clock.now());

    timers.schedule(() => {
      seen.push(clock.now());
    }, 20);
  };

  timers.schedule(() => {
    pending.push(retry());
  }, 10);

  await clock.advance(60);
  await Promise.all(pending);

  expect(seen).toStrictEqual([110, 130]);
  expect(clock.now()).toBe(160);
});

test('it wakes the tab once after elapsed time while service retries run on time', async () => {
  const clock = createClock(0);
  const seen: Array<number> = [];

  const wake = () => {
    seen.push(clock.now());
  };

  clock.scheduleWake(wake, 100);

  const cancel = clock.scheduleWake(wake, 200);

  clock.schedule(() => {
    cancel();
    wake();
  }, 300);

  await clock.advance(60_000);

  expect(seen).toStrictEqual([300, 60_000]);
});
