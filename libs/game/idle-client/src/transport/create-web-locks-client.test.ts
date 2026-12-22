import { expect, onTestFinished, test } from 'bun:test';
import { ignoreRejection } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { useIdleStore } from '../state/use-idle-store';
import { createWorkerDemux } from '../worker/create-worker-demux';
import { createWorkerRuntime } from '../worker/create-worker-runtime';
import { RPC_CLIENT_TO_WORKER_CHANNEL, RPC_WORKER_TO_CLIENT_CHANNEL } from './constants';
import { createWebLocksClient } from './create-web-locks-client';

test('it envelopes an RPC call on the client-to-worker channel with a per-tab id', async () => {
  const client = createWebLocksClient({ createWorker: () => {} });

  const workerSide = new BroadcastChannel(RPC_CLIENT_TO_WORKER_CHANNEL);

  onTestFinished(() => {
    workerSide.close();
  });

  const received: Array<{ readonly data: unknown; readonly tabID: string }> = [];

  workerSide.addEventListener(
    'message',
    (event: MessageEvent<{ data: unknown; tabID: string }>) => {
      received.push(event.data);
    },
  );

  ignoreRejection(
    client.initialize({}),
    'no writer answers in this test, so the call never settles',
  );

  await waitFor(() => {
    expect(received).toHaveLength(1);
  });

  expect(typeof received[0]?.tabID).toBe('string');
});

test('it stamps every frame with the wire-contract protocol', async () => {
  const client = createWebLocksClient({ createWorker: () => {} });

  const workerSide = new BroadcastChannel(RPC_CLIENT_TO_WORKER_CHANNEL);

  onTestFinished(() => {
    workerSide.close();
  });

  const received: Array<{ readonly protocol: string }> = [];

  workerSide.addEventListener('message', (event: MessageEvent<{ protocol: string }>) => {
    received.push(event.data);
  });

  ignoreRejection(
    client.initialize({}),
    'no writer answers in this test, so the call never settles',
  );

  await waitFor(() => {
    expect(received).toHaveLength(1);
  });

  expect(received[0]?.protocol).toMatch(/^[0-9a-f]{64}$/u);
});

test('it flags writer contention when the elected writer refuses this tab', async () => {
  const client = createWebLocksClient({ createWorker: () => {} });

  const workerSide = new BroadcastChannel(RPC_CLIENT_TO_WORKER_CHANNEL);
  const workerReply = new BroadcastChannel(RPC_WORKER_TO_CLIENT_CHANNEL);

  onTestFinished(() => {
    workerSide.close();
    workerReply.close();
  });

  workerSide.addEventListener('message', (event: MessageEvent<{ tabID: string }>) => {
    workerReply.postMessage({ refused: { protocol: 'other-build' }, tabID: event.data.tabID });
  });

  await expect(client.initialize({})).toReject();

  expect(useIdleStore.getState().writerContention).toBeTrue();
});

test('it reaches the next writer after a writer from another build refused this tab', async () => {
  using runtime = createWorkerRuntime();

  const client = createWebLocksClient({ createWorker: () => {} });
  const otherBuild = createWorkerDemux({ protocol: 'other-build', upgrade: runtime.upgrade });

  await expect(client.initialize({})).toReject();

  otherBuild.stop();

  const sameBuild = createWorkerDemux({ upgrade: runtime.upgrade });

  onTestFinished(() => {
    sameBuild.stop();
  });

  const result = await client.initialize({});

  expect(result.writerDisplacedActivityID).toBeNull();
});

test('it mints a distinct tab id for each client', async () => {
  const first = createWebLocksClient({ createWorker: () => {} });
  const second = createWebLocksClient({ createWorker: () => {} });

  const workerSide = new BroadcastChannel(RPC_CLIENT_TO_WORKER_CHANNEL);

  onTestFinished(() => {
    workerSide.close();
  });

  const received: Array<{ readonly tabID: string }> = [];

  workerSide.addEventListener('message', (event: MessageEvent<{ tabID: string }>) => {
    received.push(event.data);
  });

  ignoreRejection(
    first.initialize({}),
    'no writer answers in this test, so the call never settles',
  );

  ignoreRejection(
    second.initialize({}),
    'no writer answers in this test, so the call never settles',
  );

  await waitFor(() => {
    expect(received).toHaveLength(2);
  });

  expect(received[0]?.tabID).not.toBe(received[1]?.tabID);
});
