import { expect, test } from 'bun:test';
import { formatFleetImageRef } from './format-fleet-image-ref';

test('it formats a tagged fleet image as its tag ref', () => {
  expect(
    formatFleetImageRef({
      digest: 'sha256:7a1c3e5b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c',
      repository: 'ghcr.io/acme/dashboard',
      tag: '2.4.1',
    }),
  ).toBe('ghcr.io/acme/dashboard:2.4.1');
});

test('it formats a fleet image with no tag as its digest ref', () => {
  expect(
    formatFleetImageRef({
      digest: 'sha256:3f9c2a7e1b0d4c6a8e5f7b9d1c3e5a7f9b2d4c6e8a0f1b3d5c7e9a2b4d6f8c0e',
      repository: 'ghcr.io/acme/ledger-api',
      tag: null,
    }),
  ).toBe(
    'ghcr.io/acme/ledger-api@sha256:3f9c2a7e1b0d4c6a8e5f7b9d1c3e5a7f9b2d4c6e8a0f1b3d5c7e9a2b4d6f8c0e',
  );
});
