import { expect, test } from 'bun:test';
import { findRegistrationFault } from './find-registration-fault';

test('it lets the engine of this checkout register with the image that holds it', () => {
  expect(
    findRegistrationFault({
      fleetImage: { digest: 'sha256:3f9c2a7e', repository: 'ghcr.io/acme/replay', tag: null },
      staleReason: null,
    }),
  ).toBeNull();
});

test('it refuses an image that was built before this checkout', () => {
  expect(
    findRegistrationFault({
      fleetImage: { digest: 'sha256:3f9c2a7e', repository: 'ghcr.io/acme/replay', tag: null },
      staleReason: '@acme/replay is affected by commits since the deployed SHA',
    }),
  ).toBe(
    'its image holds another engine than this checkout: @acme/replay is affected by commits since the deployed SHA; deploy it first',
  );
});

test('it refuses a fleet with no single image', () => {
  expect(findRegistrationFault({ fleetImage: null, staleReason: null })).toBe(
    'its machines run no single image; deploy it first',
  );
});
