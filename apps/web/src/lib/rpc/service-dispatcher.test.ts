import { expect, test } from 'bun:test';
import { SERVICE_SOCKET_KEEP_ALIVE_MS } from './service-dispatcher';

test('it lets go of an idle service socket before a Bun server with its default idle timeout can close it', () => {
  expect(SERVICE_SOCKET_KEEP_ALIVE_MS).toBeLessThan(8000);
});
