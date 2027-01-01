import { expect, test } from 'bun:test';
import { ORPCError, ResponseError } from '@orpc/client';
import { createORPCErrorConstructorMap } from '@orpc/contract';
import { qaContract } from '@vers/accounts-contract';
import { formatQARequestError } from './format-qa-request-error';

function setupTest() {
  return {
    userErrors: createORPCErrorConstructorMap(qaContract.createUser['~orpc'].errorMap),
  };
}

test('it points an existing account at qa:reset', () => {
  const ctx = setupTest();
  const error = ctx.userErrors.CONFLICT({ data: { field: 'email' } });

  const user = {
    avatarName: 'qaheron',
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    username: 'qa_heron',
  };

  expect(formatQARequestError(error, { host: 'localhost:3000', user })).toBe(
    'qa-heron@qa.versidle.com already exists; run qa:reset --user qa-heron --all first',
  );
});

test('it asks for another account name when the username clashes', () => {
  const ctx = setupTest();
  const error = ctx.userErrors.CONFLICT({ data: { field: 'username' } });

  const user = {
    avatarName: 'qaaah',
    email: 'qa.007@qa.versidle.com',
    name: 'qa.007',
    username: 'qa_007',
  };

  expect(formatQARequestError(error, { host: 'localhost:3000', user })).toBe(
    'another account holds the username qa_007; pick another --user',
  );
});

test('it names the host when a service refuses a call without the QA seeding scope', () => {
  const ctx = setupTest();
  const error = ctx.userErrors.FORBIDDEN({ data: {} });

  const user = {
    avatarName: 'qaheron',
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    username: 'qa_heron',
  };

  expect(formatQARequestError(error, { host: 'app.example.dev', user })).toBe(
    'app.example.dev forwarded the call without the QA seeding scope',
  );
});

test.each([
  { expected: 'preview.example.dev refused QA_SEED_TOKEN', status: 401 },
  {
    expected:
      'preview.example.dev has QA seeding switched off; set QA_SEED_TOKEN, SIGNING_KEY and GAME_URL on its web app',
    status: 404,
  },
  {
    expected:
      'preview.example.dev answered 503 and may still have done the work; run qa:reset --user qa-heron --all, then start again',
    status: 503,
  },
  { expected: 'preview.example.dev answered 502: Service Unavailable', status: 502 },
])('it explains a $status from the edge', (row) => {
  const error = new ORPCError('UNKNOWN', {
    cause: new ResponseError({ response: { body: undefined, headers: {}, status: row.status } }),
    message: 'Service Unavailable',
  });

  const user = {
    avatarName: 'qaheron',
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    username: 'qa_heron',
  };

  expect(formatQARequestError(error, { host: 'preview.example.dev', user })).toBe(row.expected);
});

test('it passes a transport failure through with its own message', () => {
  const user = {
    avatarName: 'qaheron',
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    username: 'qa_heron',
  };

  expect(
    formatQARequestError(new Error('connect ECONNREFUSED 127.0.0.1:3000'), {
      host: 'localhost:3000',
      user,
    }),
  ).toBe('connect ECONNREFUSED 127.0.0.1:3000');
});
