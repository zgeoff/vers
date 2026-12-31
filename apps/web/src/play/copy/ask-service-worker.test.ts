import { expect, test } from 'bun:test';
import { createFakeClock } from '@zgeoff/testing/clock';
import { askServiceWorker } from './ask-service-worker';

test('it gives the worker the question, and the page its answer', async () => {
  const asked: Array<unknown> = [];

  const answer = await askServiceWorker(
    createFakeClock(),
    {
      postMessage: (question, ports) => {
        asked.push(question);
        ports[0]?.postMessage(true);
      },
    },
    { kind: 'take-over' },
  );

  expect({ answer, asked }).toStrictEqual({ answer: true, asked: [{ kind: 'take-over' }] });
});

test('it takes a worker that never answers for a no', async () => {
  const clock = createFakeClock();
  const answer = askServiceWorker(clock, { postMessage: () => {} }, { kind: 'take-over' });

  clock.advance(5000);

  await expect(answer).resolves.toBe(false);
});
