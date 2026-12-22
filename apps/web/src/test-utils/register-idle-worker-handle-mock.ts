import { afterEach, mock } from 'bun:test';
import { useSyncExternalStore } from 'react';
import { idleWorkerHandleStub } from './idle-worker-handle-stub';

export async function registerIdleWorkerHandleMock(): Promise<void> {
  afterEach(() => {
    idleWorkerHandleStub.reset();
  });

  await mock.module('../lib/idle/use-idle-worker-handle', () => ({
    useIdleWorkerHandle: () =>
      useSyncExternalStore(idleWorkerHandleStub.subscribe, idleWorkerHandleStub.get),
  }));
}
