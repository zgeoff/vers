import { expect, test } from 'bun:test';
import { pickQARequestRoute } from './pick-qa-request-route';

test.each([
  { path: ['createQAAccount'], procedure: 'createQAAccount', service: 'activity' },
  { path: ['qa', 'createUser'], procedure: 'qa/createUser', service: 'accounts' },
  { path: ['qa', 'getUser'], procedure: 'qa/getUser', service: 'accounts' },
  { path: ['qa', 'removeUser'], procedure: 'qa/removeUser', service: 'accounts' },
] as const)('it sends the QA token holder calling $procedure to $service', (row) => {
  expect(
    pickQARequestRoute({
      authorization: 'Bearer placeholder-qa-token-placeholder',
      configuredToken: 'placeholder-qa-token-placeholder',
      procedurePath: row.path,
    }),
  ).toStrictEqual({ kind: 'forwarded', procedure: row.procedure, service: row.service });
});

test('it reports the endpoint as disabled when no token is configured, whatever the caller sends', () => {
  expect(
    pickQARequestRoute({
      authorization: 'Bearer placeholder-qa-token-placeholder',
      configuredToken: undefined,
      procedurePath: ['createQAAccount'],
    }),
  ).toStrictEqual({ kind: 'refused', reason: 'disabled' });
});

test.each([
  { authorization: null },
  { authorization: 'placeholder-qa-token-placeholder' },
  { authorization: 'Bearer placeholder-qa-token-placeholde' },
  { authorization: 'Bearer placeholder-qa-token-placeholder0' },
  { authorization: 'Basic placeholder-qa-token-placeholder' },
])('it refuses the authorization header $authorization', (row) => {
  expect(
    pickQARequestRoute({
      authorization: row.authorization,
      configuredToken: 'placeholder-qa-token-placeholder',
      procedurePath: ['createQAAccount'],
    }),
  ).toStrictEqual({ kind: 'refused', reason: 'unauthorized' });
});

test('it refuses a caller without the token before it looks at the procedure', () => {
  expect(
    pickQARequestRoute({
      authorization: null,
      configuredToken: 'placeholder-qa-token-placeholder',
      procedurePath: ['getCurrentActivity'],
    }),
  ).toStrictEqual({ kind: 'refused', reason: 'unauthorized' });
});

test.each([
  { procedurePath: ['getCurrentActivity'] },
  { procedurePath: ['stopActivity'] },
  { procedurePath: [] },
  { procedurePath: ['createQAAccount', 'extra'] },
  { procedurePath: ['user', 'getUser'] },
  { procedurePath: ['getUser'] },
  { procedurePath: ['qa'] },
  { procedurePath: ['qa', 'getUser', 'extra'] },
])('it refuses the QA token holder calling $procedurePath', (row) => {
  expect(
    pickQARequestRoute({
      authorization: 'Bearer placeholder-qa-token-placeholder',
      configuredToken: 'placeholder-qa-token-placeholder',
      procedurePath: row.procedurePath,
    }),
  ).toStrictEqual({ kind: 'refused', reason: 'unknown-procedure' });
});
