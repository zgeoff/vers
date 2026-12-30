import { expect, jest, onTestFinished, test } from 'bun:test';
import { createGameCalls } from './create-game-calls';
import { openGamePeer } from './open-game-peer';

interface TestGame {
  readonly readAccountID: (avatarID: unknown) => Promise<unknown>;
}

interface SentCall {
  readonly id: number;
}

async function setupTest() {
  const peers = new MessageChannel();

  const sent: Array<SentCall> = [];
  let onCall = Promise.withResolvers<undefined>();

  onTestFinished(() => {
    jest.useRealTimers();
    peers.port1.close();
    peers.port2.close();
  });

  peers.port1.addEventListener('message', (event: MessageEvent<SentCall>) => {
    sent.push(event.data);
    onCall.resolve(undefined);
  });

  peers.port1.start();
  peers.port1.postMessage({ kind: 'account', accountID: 'saved-account' });

  const peer = await openGamePeer(peers.port2);

  jest.useFakeTimers();

  return {
    peer,
    game: createGameCalls<TestGame>(peer, { readAccountID: true }),
    waitForCall: async () => {
      await onCall.promise;

      onCall = Promise.withResolvers<undefined>();

      return sent.at(-1)?.id;
    },
    answer: (id: number | undefined, answer: unknown) => {
      peers.port1.postMessage({ kind: 'answered', id, answer });
    },
  };
}

test('it takes an answer that comes just inside 5 seconds, and leaves no timer', async () => {
  const ctx = await setupTest();

  const call = ctx.game.readAccountID('avatar-1');

  const id = await ctx.waitForCall();

  jest.advanceTimersByTime(4999);
  ctx.answer(id, { kind: 'not-found' });

  const answer = await call;

  expect({ answer, timers: jest.getTimerCount() }).toStrictEqual({
    answer: { kind: 'not-found' },
    timers: 0,
  });
});

test('it reports a call as unknown when the game stays silent for 5 seconds', async () => {
  const ctx = await setupTest();

  const call = ctx.game.readAccountID('avatar-1');

  await ctx.waitForCall();

  jest.advanceTimersByTime(5000);

  const answer = await call;

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test('it never gives a late answer to the next call', async () => {
  const ctx = await setupTest();

  const late = ctx.game.readAccountID('avatar-1');

  const lateID = await ctx.waitForCall();

  jest.advanceTimersByTime(5000);

  const first = await late;

  const next = ctx.game.readAccountID('avatar-2');

  const nextID = await ctx.waitForCall();

  ctx.answer(lateID, { kind: 'found', accountID: 'late' });
  ctx.answer(nextID, { kind: 'found', accountID: 'next' });

  const second = await next;

  expect({ first, second }).toStrictEqual({
    first: { kind: 'unknown' },
    second: { kind: 'found', accountID: 'next' },
  });
});

test('it refuses to start with a call that the link does not carry', async () => {
  const ctx = await setupTest();

  expect(() => createGameCalls(ctx.peer, { addVersion: true })).toThrow(
    'Unknown game call addVersion',
  );
});

test('it throws at once, and leaves no timer, when a call cannot be sent', async () => {
  const ctx = await setupTest();

  await expect(ctx.game.readAccountID(() => 'a function')).rejects.toMatchObject({
    name: 'DataCloneError',
  });

  expect(jest.getTimerCount()).toBe(0);
});
