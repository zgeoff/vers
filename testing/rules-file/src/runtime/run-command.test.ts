import { expect, test } from 'bun:test';
import { runCommand } from './run-command';

test('it stops an engine that never returns', async () => {
  await expect(runCommand(['bun', '-e', 'setTimeout(()=>{},1500)'], 50)).rejects.toThrow(
    'timed out',
  );
});

test('it times out while a descendant still holds stdout open', async () => {
  const start = performance.now();

  await expect(runCommand(['sh', '-c', 'sleep 5 & wait'], 100)).rejects.toThrow('timed out');

  expect(performance.now() - start).toBeLessThan(1500);
});
