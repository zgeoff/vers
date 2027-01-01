import { expect, test } from 'bun:test';
import { buildAuthHref } from './build-auth-href';

test('it adds each parameter that has a value', () => {
  expect(buildAuthHref('/signup', { reason: undefined, redirect: '/play/stash?sort=new' })).toBe(
    '/signup?redirect=%2Fplay%2Fstash%3Fsort%3Dnew',
  );
});

test('it gives the bare path when no parameter has a value', () => {
  expect(buildAuthHref('/login', { redirect: undefined })).toBe('/login');
});
