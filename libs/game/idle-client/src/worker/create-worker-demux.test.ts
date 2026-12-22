import { expect, mock, onTestFinished, test } from 'bun:test';
import { onMessagePortClose } from '@orpc/client/message-port';
import { ActivityFailureAction } from '@vers/idle-core';
import { createAuthedServiceClient, createViewer } from '@vers/mock-services';
import { ignoreRejection } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import type { ActivityServiceClient } from '../submission/types';
import { buildProtocolStamp } from '../transport/build-protocol-stamp';
import { RPC_CLIENT_TO_WORKER_CHANNEL } from '../transport/constants';
import { createBroadcastPort } from '../transport/create-broadcast-port';
import { createWorkerClient } from '../transport/create-worker-client';
import { createWorkerDemux } from './create-worker-demux';
import { createWorkerRuntime } from './create-worker-runtime';

interface SetupTestConfig {
  readonly userID: string;
}

async function setupTest(config: Readonly<SetupTestConfig>) {
  const client = await createAuthedServiceClient<ActivityServiceClient>('activity', config.userID);

  return { client };
}

test('it upgrades an unseen tab id into its own virtual port and answers its calls', async () => {
  using runtime = createWorkerRuntime();

  const demux = createWorkerDemux({ upgrade: runtime.upgrade });

  onTestFinished(() => {
    demux.stop();
  });

  const client = createWorkerClient(createBroadcastPort());

  const result = await client.initialize({});

  expect(result.writerDisplacedActivityID).toBeNull();
});

test('it keeps two tabs isolated under interleaved concurrent calls', async () => {
  const viewer = await createViewer();
  const ctx = await setupTest({ userID: viewer.user.id });

  using runtime = createWorkerRuntime({ client: ctx.client });

  const demux = createWorkerDemux({ upgrade: runtime.upgrade });

  onTestFinished(() => {
    demux.stop();
  });

  const tabA = createWorkerClient(createBroadcastPort());
  const tabB = createWorkerClient(createBroadcastPort());

  const [resultA, resultB] = await Promise.all([
    tabA.setFailureAction({
      avatarID: viewer.avatar.id,
      failureAction: ActivityFailureAction.Retry,
    }),
    tabB.setFailureAction({
      avatarID: viewer.avatar.id,
      failureAction: ActivityFailureAction.Abort,
    }),
  ]);

  expect(resultA).toStrictEqual({ failureAction: ActivityFailureAction.Retry });
  expect(resultB).toStrictEqual({ failureAction: ActivityFailureAction.Abort });
});

test('it evicts an idle tab and re-upgrades a re-appearing tab id', async () => {
  using runtime = createWorkerRuntime();

  const closes: Array<string> = [];

  const upgrade = mock((...args: Parameters<typeof runtime.upgrade>) => {
    onMessagePortClose(args[0], () => {
      closes.push('close');
    });

    runtime.upgrade(...args);
  });

  const demux = createWorkerDemux({ evictAfterMs: 20, upgrade });

  onTestFinished(() => {
    demux.stop();
  });

  const first = createWorkerClient(createBroadcastPort({ tabID: 'tab-x' }));

  await first.initialize({});

  expect(upgrade).toHaveBeenCalledTimes(1);

  await waitFor(() => {
    expect(closes).toStrictEqual(['close']);
  });

  const second = createWorkerClient(createBroadcastPort({ tabID: 'tab-x' }));

  ignoreRejection(
    second.initialize({}),
    'the test reads the upgrade, and the sweep can end the call first',
  );

  await waitFor(() => {
    expect(upgrade).toHaveBeenCalledTimes(2);
  });
});

test('it fires the virtual port close listeners when the sweep evicts an idle tab', async () => {
  const closes: Array<string> = [];

  const demux = createWorkerDemux({
    evictAfterMs: 20,
    upgrade: (port) => {
      onMessagePortClose(port, () => {
        closes.push('close');
      });
    },
  });

  onTestFinished(() => {
    demux.stop();
  });

  const channel = new BroadcastChannel(RPC_CLIENT_TO_WORKER_CHANNEL);

  onTestFinished(() => {
    channel.close();
  });

  channel.postMessage({ data: 'ping', protocol: buildProtocolStamp(), tabID: 'tab-idle' });

  await waitFor(() => {
    expect(closes).toStrictEqual(['close']);
  });
});

test('it refuses a tab from another build by name instead of upgrading it', async () => {
  using runtime = createWorkerRuntime();

  const upgrade = mock(runtime.upgrade);
  const demux = createWorkerDemux({ protocol: 'worker-build', upgrade });

  onTestFinished(() => {
    demux.stop();
  });

  const refusals: Array<string> = [];

  const client = createWorkerClient(
    createBroadcastPort({
      onRefused: (workerProtocol) => {
        refusals.push(workerProtocol);
      },
      protocol: 'tab-build',
    }),
  );

  // the refusal closes the tab's port, so the call settles with a closed error
  await expect(client.initialize({})).toReject();

  expect(refusals).toStrictEqual(['worker-build']);
  expect(upgrade).not.toHaveBeenCalled();
});
