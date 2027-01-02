import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { requireEnvVar } from './require-env-var';

test('it returns the value of a set environment variable', () => {
  updateEnv('REQUIRED_TEST_VAR', 'abc123');

  expect(requireEnvVar('REQUIRED_TEST_VAR', 'needed for this test')).toBe('abc123');
});

test('it throws naming the variable and the reason when unset', () => {
  updateEnv('REQUIRED_TEST_VAR', undefined);

  expect(() => requireEnvVar('REQUIRED_TEST_VAR', 'needed for this test')).toThrowWithMessage(
    Error,
    'REQUIRED_TEST_VAR must be set — needed for this test',
  );
});

test('it throws for an empty-string value', () => {
  updateEnv('REQUIRED_TEST_VAR', '');

  expect(() => requireEnvVar('REQUIRED_TEST_VAR', 'needed for this test')).toThrow();
});
