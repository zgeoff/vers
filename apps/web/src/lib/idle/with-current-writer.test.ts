import { expect, mock, test } from 'bun:test';
import { advanceWriterGeneration } from '@vers/idle-client';
import { withCurrentWriter } from './with-current-writer';

test('it sends the call again to the new writer when a writer change aborts it', async () => {
  const send = mock((signal: AbortSignal) => Promise.resolve(signal.aborted));

  send.mockImplementationOnce(() => {
    advanceWriterGeneration();

    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  });

  await expect(withCurrentWriter(send)).resolves.toBeFalse();

  expect(send).toHaveBeenCalledTimes(2);
});

test('it rejects without a second call when the call fails under the same writer', async () => {
  const send = mock(() => Promise.reject(new Error('worker gone')));

  await expect(withCurrentWriter(send)).rejects.toThrowWithMessage(Error, 'worker gone');

  expect(send).toHaveBeenCalledOnce();
});
