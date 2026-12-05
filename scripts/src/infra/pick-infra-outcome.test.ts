import { expect, test } from 'bun:test';
import { pickInfraOutcome } from './pick-infra-outcome';

test('it applies a plan that no hold stops', () => {
  expect(pickInfraOutcome([])).toBe('apply');
});

test('it holds a plan with any hold', () => {
  expect(pickInfraOutcome(['delete urn:pulumi:prod::vers-infra::neon:index/role:Role::app'])).toBe(
    'held',
  );
});
