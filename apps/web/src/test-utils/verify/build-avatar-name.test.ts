import { expect, test } from 'bun:test';
import { buildAvatarName } from './build-avatar-name';

test('it builds a name of twelve lowercase letters', () => {
  expect(buildAvatarName()).toMatch(/^[a-z]{12}$/u);
});

test('it builds a different name on each call', () => {
  expect(buildAvatarName()).not.toBe(buildAvatarName());
});
