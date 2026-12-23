import { expect, mock, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { createStubWorkerContext } from '../test-utils/create-stub-worker-context';
import { handleDisconnectMessage } from './handle-disconnect-message';

test('it closes the calling connection once the current turn finishes', async () => {
  const close = mock(() => {});

  handleDisconnectMessage(createStubWorkerContext(), { close });

  expect(close).not.toHaveBeenCalled();

  await waitFor(() => {
    expect(close).toHaveBeenCalledOnce();
  });
});
