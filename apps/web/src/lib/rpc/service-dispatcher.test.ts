import { expect, test } from 'bun:test';
import { SERVICE_AGENT_OPTIONS } from './service-dispatcher';

// a Bun server with the default idle timeout closes an idle socket 8s after its last reply at the
// earliest, as measured on Bun 1.5
test('it drops an idle service socket before a Bun server with the default idle timeout can close it', () => {
  expect(SERVICE_AGENT_OPTIONS).toStrictEqual({
    keepAliveMaxTimeout: expect.toBeWithin(1, 8000),
    keepAliveTimeout: expect.toBeWithin(1, 8000),
  });
});
