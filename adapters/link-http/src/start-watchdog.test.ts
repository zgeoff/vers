import { expect, onTestFinished, test } from 'bun:test';

test('it kills a child whose main thread stops moving', async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      '-e',
      `import {startWatchdog} from './start-watchdog';startWatchdog(250);while(true){}`,
    ],
    { cwd: import.meta.dir },
  );

  onTestFinished(() => {
    child.kill();
  });

  await child.exited;

  expect(child.signalCode).toBe('SIGKILL');
});
