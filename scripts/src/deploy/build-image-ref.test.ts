import { expect, test } from 'bun:test';
import { buildImageRef } from './build-image-ref';

test('it derives the ghcr ref from app and sha', () => {
  expect(buildImageRef('vers-app-web', 'abc123')).toBe('ghcr.io/zgeoff/vers-app-web:abc123');
});
