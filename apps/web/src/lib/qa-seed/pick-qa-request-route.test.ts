import { expect, test } from 'bun:test';
import { pickQARequestRoute } from './pick-qa-request-route';

test.each([
  { path: ['qa', 'createUser'], procedure: 'qa/createUser' },
  { path: ['qa', 'getUser'], procedure: 'qa/getUser' },
  { path: ['qa', 'removeUser'], procedure: 'qa/removeUser' },
])('it sends the QA token holder calling $procedure to the accounts service', (row) => {
  expect(
    pickQARequestRoute({
      authorization: 'Bearer placeholder-qa-token-placeholder',
      configuredToken: 'placeholder-qa-token-placeholder',
      procedurePath: row.path,
    }),
  ).toStrictEqual({ kind: 'accounts', procedure: row.procedure });
});

test.each([{ call: 'createTestAvatar' }, { call: 'resetTestAccount' }] as const)(
  'it sends the QA token holder calling $call to the game',
  (row) => {
    expect(
      pickQARequestRoute({
        authorization: 'Bearer placeholder-qa-token-placeholder',
        configuredToken: 'placeholder-qa-token-placeholder',
        procedurePath: [row.call],
      }),
    ).toStrictEqual({ kind: 'game', call: row.call });
  },
);

test('it reports the endpoint as disabled when no token is configured, whatever the caller sends', () => {
  expect(
    pickQARequestRoute({
      authorization: 'Bearer placeholder-qa-token-placeholder',
      configuredToken: undefined,
      procedurePath: ['createTestAvatar'],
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
      procedurePath: ['createTestAvatar'],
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
  { procedurePath: ['createQAAccount'] },
  { procedurePath: [] },
  { procedurePath: ['createTestAvatar', 'extra'] },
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
