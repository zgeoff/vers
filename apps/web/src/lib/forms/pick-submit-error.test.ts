import { expect, test } from 'bun:test';
import { pickSubmitError } from './pick-submit-error';

test('it asks for a wait after a 429 response', () => {
  expect(pickSubmitError(new Response(null, { status: 429 }))).toBe(
    'Too many tries. Please wait a minute, then try again.',
  );
});

test('it gives the generic message for any other response', () => {
  expect(pickSubmitError(new Response(null, { status: 400 }))).toBe(
    'Something went wrong. Please try again.',
  );
});

test('it gives the generic message for an error', () => {
  expect(pickSubmitError(new Error('Service Unavailable'))).toBe(
    'Something went wrong. Please try again.',
  );
});
