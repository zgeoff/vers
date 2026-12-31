import { expect, test } from 'bun:test';
import { buildServiceAudience } from './build-service-audience';

test('it prefixes a service name with service-', () => {
  expect(buildServiceAudience('avatar')).toBe('service-avatar');
  expect(buildServiceAudience('accounts')).toBe('service-accounts');
  expect(buildServiceAudience('replay-provider')).toBe('service-replay-provider');
});
