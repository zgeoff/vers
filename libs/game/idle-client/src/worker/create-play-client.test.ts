import { expect, mock, onTestFinished, test } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { createId } from '@paralleldrive/cuid2';
import { createTraceContext } from '@vers/trace';
import { systemClock } from '@zgeoff/std';
import { createMemoryOutbox } from '../test-utils/create-memory-outbox';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { createPlayClient } from './create-play-client';

test('it tells the tabs nothing about a request that finishes after the worker stopped', async () => {
  const seeded = Promise.withResolvers<undefined>();
  const broadcast = mock(() => {});

  const play = createPlayClient({
    clock: systemClock,
    createGameAPI: () => createStubWorkerContext().getClient(),
    createID: createId,
    createTrace: createTraceContext,
    outbox: { ...createMemoryOutbox(), readFailureActionCache: () => seeded.promise },
    tabs: { broadcast },
  });

  onTestFinished(play.stop);

  const client = createRouterClient(play.router, { context: { close: () => {} } });
  const stopping = client.stopActivity({ activityID: 'act_1', avatarID: 'avatar_1' });

  play.stop();
  seeded.resolve(undefined);

  await stopping;

  expect(broadcast).not.toHaveBeenCalled();
});
