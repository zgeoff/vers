import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import { APP_NUMBER } from '@vers/game-contract/constants';
import type { GameCalls, Sessions } from '@vers/play';
import { createPlayerRoutes } from '@vers/service-http';
import { createPlayersRouter } from './create-players-router';

type SessionState = Awaited<ReturnType<Sessions['readSession']>>;

function setupTest() {
  const events: Array<unknown> = [];
  const sessions: Array<SessionState> = [];
  const failures: Array<string> = [];

  const game: GameCalls['players'] = {
    deliver: unbuilt,
    openAvatar: unbuilt,
    readRecords: unbuilt,
    revealNodes: unbuilt,
    readContent: unbuilt,
    readRulesFile: unbuilt,
    readRewards: unbuilt,
    readGoods: unbuilt,
    createAvatar: unbuilt,
    listAvatars: unbuilt,
    renameAvatar: () => Promise.reject(new Error(failures.shift())),
    deleteAvatar: (player) => {
      events.push(['deleteAvatar', player]);

      return Promise.resolve({ kind: 'deleted' });
    },
    readSignInNumber: () => {
      events.push('readSignInNumber');

      return 7;
    },
    createSignInNumber: (_player, observed) => {
      events.push(['createSignInNumber', observed]);

      return Promise.resolve({ signInNumber: 8 });
    },
    takeDevice: (_player, _input, observed) => {
      events.push(['takeDevice', observed]);

      return Promise.resolve({ kind: 'later-sign-in-won' });
    },
    leaveDevice: (_player, _input, observed) => {
      events.push(['leaveDevice', observed]);

      return Promise.resolve({ kind: 'left', kept: [] });
    },
  };

  const router = createPlayersRouter(game, (session) => {
    events.push(['readSession', session]);

    return Promise.resolve(sessions.shift() ?? { kind: 'unknown' });
  });

  const routes = createPlayerRoutes(router);

  const send = (name: string, input?: unknown, app = String(APP_NUMBER)) => {
    const request = new Request(`http://game/players/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-vers-app': app },
      body: JSON.stringify({ json: input }),
    });

    return routes.handlePlayerCall(request, { accountID: 'ada', sessionID: 'first' });
  };

  return { events, failures, send, sessions };
}

test.each([
  { name: 'deleteAvatar', input: { avatarID: 'a', name: 'Sage' } },
  { name: 'createSignInNumber', input: undefined },
  { name: 'takeDevice', input: { deviceID: 'one', signInNumber: 1, histories: [] } },
  { name: 'leaveDevice', input: { deviceID: 'one', signInNumber: 1, keep: [] } },
])('it refuses $name when the session has ended or accounts has no answer', async (row) => {
  const ctx = setupTest();

  ctx.sessions.push({ kind: 'ended' }, { kind: 'unknown' });

  const ended = await ctx.send(row.name, row.input);
  const unknown = await ctx.send(row.name, row.input);

  expect([ended.status, unknown.status]).toStrictEqual([401, 503]);
  expect(ctx.events).not.toContainEqual([row.name, expect.anything()]);
});

test.each([
  { name: 'createSignInNumber', input: undefined, answer: { signInNumber: 8 } },
  {
    name: 'takeDevice',
    input: { deviceID: 'one', signInNumber: 1, histories: [] },
    answer: { kind: 'later-sign-in-won' },
  },
  {
    name: 'leaveDevice',
    input: { deviceID: 'one', signInNumber: 1, keep: [] },
    answer: { kind: 'left', kept: [] },
  },
])('it passes $name the sign-in number it read before it asked accounts', async (row) => {
  const ctx = setupTest();

  ctx.sessions.push({ kind: 'live' });

  const reply = await ctx.send(row.name, row.input);

  await expect(reply.json()).resolves.toStrictEqual({ json: row.answer });

  expect(ctx.events).toStrictEqual([
    'readSignInNumber',
    ['readSession', { accountID: 'ada', sessionID: 'first' }],
    [row.name, 7],
  ]);
});

test('it deletes an avatar for the caller of a live session', async () => {
  const ctx = setupTest();

  ctx.sessions.push({ kind: 'live' });

  const reply = await ctx.send('deleteAvatar', { avatarID: 'a', name: 'Sage' });

  await expect(reply.json()).resolves.toStrictEqual({ json: { kind: 'deleted' } });

  expect(ctx.events).toStrictEqual([
    ['readSession', { accountID: 'ada', sessionID: 'first' }],
    ['deleteAvatar', { accountID: 'ada', sessionID: 'first' }],
  ]);
});

test.each([
  { thrown: 'BAD_REQUEST', status: 400 },
  { thrown: 'UNAUTHORIZED', status: 401 },
  { thrown: 'NOT_FOUND', status: 404 },
  { thrown: 'disk full', status: 500 },
])('it answers $status when the game throws $thrown', async (row) => {
  const ctx = setupTest();

  ctx.failures.push(row.thrown);

  const reply = await ctx.send('renameAvatar', { avatarID: 'a', name: 'Sage' });

  expect(reply.status).toBe(row.status);
});

test('it refuses input that breaks the contract before it reads the session', async () => {
  const ctx = setupTest();

  const reply = await ctx.send('takeDevice', { deviceID: 1 });

  expect(reply.status).toBe(400);
  expect(ctx.events).toStrictEqual([]);
});

test.each([
  { name: 'an outdated app', app: '1', status: 426 },
  { name: 'an app that is newer than the server', app: '99', status: 503 },
])('it refuses every call of $name before it reads the session', async (row) => {
  const ctx = setupTest();

  const reply = await ctx.send('createSignInNumber', undefined, row.app);

  expect(reply.status).toBe(row.status);
  expect(ctx.events).toStrictEqual([]);
});
