import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { openPeerPort } from './open-peer-port';
import { createMockLocks } from './test-utils/create-mock-locks';

function setupTest() {
  const channel = new MessageChannel();

  onTestFinished(() => {
    channel.port1.close();
    channel.port2.close();
  });

  return { channel, locks: createMockLocks() };
}

test('it frees its lock once the other side is gone, though it lives on', async () => {
  const ctx = setupTest();
  const page = ctx.locks.openClient();
  const worker = ctx.locks.openClient();

  openPeerPort(ctx.channel.port1, page);

  const port = openPeerPort(ctx.channel.port2, worker);
  const closed = Promise.withResolvers<void>();

  port.addEventListener('close', () => {
    closed.resolve();
  });

  await waitFor(() => {
    expect(ctx.locks.readHeld()).toHaveLength(2);
  });

  page.kill();

  await closed.promise;

  await waitFor(() => {
    expect(ctx.locks.readHeld()).toBeEmpty();
  });
});

test('it closes when the browser refuses it a lock', async () => {
  const ctx = setupTest();
  const closed = Promise.withResolvers<string>();

  const port = openPeerPort(ctx.channel.port1, {
    request: () => Promise.reject(new Error('refused')),
  });

  port.addEventListener('close', (event) => {
    closed.resolve(event.type);
  });

  await expect(closed.promise).resolves.toBe('close');
});
