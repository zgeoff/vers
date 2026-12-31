import { expect, test } from 'bun:test';
import { readRulesPackages } from './read-rules-packages';

test('it lists the rules, and each package whose code they reach', () => {
  expect(readRulesPackages()).toIncludeAllMembers([
    'libs/canonical-json',
    'modules/fight',
    'modules/rolls',
    'modules/rules',
  ]);
});

test('it leaves out a package that the rules only take types from', () => {
  expect(readRulesPackages()).not.toIncludeAnyMembers(['libs/ledger-contract', 'libs/report']);
});
