import { expect, test } from 'bun:test';
import { readAllActivityStarts } from '../submission/read-all-activity-starts';
import { readLastStartedActivity } from '../submission/read-last-started-activity';
import { writeLastStartedActivity } from '../submission/write-last-started-activity';
import { writeNodeSeeds } from '../submission/write-node-seeds';
import { writeStartStamps } from '../submission/write-start-stamps';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { createMockNodeSeed } from '../test-utils/factories/create-mock-node-seed';
import { runStartFlow } from './run-start-flow';
import type { FlowSignals } from './types';

test('it keeps no start for a tap that another one replaced as it was saved', async () => {
  const context = createStubWorkerContext({ bundledEngineHash: 'engine_hash_replaced' });
  const seed = createMockNodeSeed({ avatarID: 'avatar_replaced_tap', nodeID: '0_0' });

  context.registerReconstruction(seed.avatarID);
  context.setStartToken('first-tap');

  await writeNodeSeeds(seed.avatarID, [seed]);
  await writeStartStamps({ keyVersion: 1, secretRef: 'worldmap', secretVersion: 1 });
  await writeLastStartedActivity({ avatarID: seed.avatarID, lastActivityID: 'act_before' });

  const signals: FlowSignals = {
    cancel: context.getCancelSignal(),
    stop: context.getStopSignal(),
  };

  const result = await runStartFlow(
    {
      ...context,
      writeMintedActivityStart: async (row) => {
        await context.writeMintedActivityStart(row);

        context.setStartToken('second-tap');
      },
    },
    { avatarID: seed.avatarID, scopeID: seed.nodeID, scopeType: 'world_map_node' },
    'first-tap',
    signals,
  );

  const starts = await readAllActivityStarts();
  const lastStarted = await readLastStartedActivity(seed.avatarID);

  expect(result).toStrictEqual({ kind: 'failed' });
  expect(starts).toStrictEqual([]);
  expect(lastStarted).toStrictEqual({ avatarID: seed.avatarID, lastActivityID: 'act_before' });
});
