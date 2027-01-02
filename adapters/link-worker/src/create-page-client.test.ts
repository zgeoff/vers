import { expect, jest, onTestFinished, test } from 'bun:test';
import { createPageClient } from './create-page-client';

interface TestCalls {
  readonly deliver: (player: object, input: unknown) => Promise<unknown>;
}

interface SentCall {
  readonly id: number;
}

function setupTest() {
  const channel = new MessageChannel();

  const sent: Array<SentCall> = [];
  let onCall = Promise.withResolvers<undefined>();

  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
    channel.port1.close();
    channel.port2.close();
  });

  channel.port2.addEventListener('message', (event: MessageEvent<SentCall>) => {
    sent.push(event.data);
    onCall.resolve(undefined);
  });

  channel.port2.start();

  return {
    client: createPageClient<TestCalls>(channel.port1, { deliver: true }),
    createClient: () => createPageClient<TestCalls>(channel.port1, { deliver: true }),
    waitForCall: async () => {
      await onCall.promise;

      onCall = Promise.withResolvers<undefined>();

      return sent.at(-1)?.id;
    },
    answer: (id: number | undefined, answer: unknown) => {
      channel.port2.postMessage({ kind: 'answered', id, answer });
    },
  };
}

test('it takes an answer that comes just inside 15 seconds, and leaves no timer', async () => {
  const ctx = setupTest();
  const call = ctx.client.deliver({});

  const id = await ctx.waitForCall();

  jest.advanceTimersByTime(14_999);
  ctx.answer(id, 'landed');

  const answer = await call;

  expect({ answer, timers: jest.getTimerCount() }).toStrictEqual({
    answer: { kind: 'answered', value: 'landed' },
    timers: 0,
  });
});

test('it gives no answer when the worker stays silent for 15 seconds', async () => {
  const ctx = setupTest();
  const call = ctx.client.deliver({});

  await ctx.waitForCall();

  jest.advanceTimersByTime(15_000);

  const answer = await call;

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});

test('it never gives a late answer to the next call', async () => {
  const ctx = setupTest();
  const late = ctx.client.deliver({});

  const lateID = await ctx.waitForCall();

  jest.advanceTimersByTime(15_000);

  const first = await late;

  const next = ctx.client.deliver({});

  const nextID = await ctx.waitForCall();

  ctx.answer(lateID, 'late');
  ctx.answer(nextID, 'next');

  const second = await next;

  expect({ first, second }).toStrictEqual({
    first: { kind: 'no-answer' },
    second: { kind: 'answered', value: 'next' },
  });
});

test('it gives no answer at once, and leaves no timer, when a call cannot be sent', async () => {
  const ctx = setupTest();

  const answer = await ctx.client.deliver(() => 'a function');

  expect({ answer, timers: jest.getTimerCount() }).toStrictEqual({
    answer: { kind: 'no-answer' },
    timers: 0,
  });
});

test('it gives two clients of one port their own answers', async () => {
  const ctx = setupTest();
  const first = ctx.client.deliver('first');

  const firstID = await ctx.waitForCall();

  const second = ctx.createClient().deliver('second');

  const secondID = await ctx.waitForCall();

  ctx.answer(secondID, 'to the second');
  ctx.answer(firstID, 'to the first');

  const answers = await Promise.all([first, second]);

  expect(answers).toStrictEqual([
    { kind: 'answered', value: 'to the first' },
    { kind: 'answered', value: 'to the second' },
  ]);
});
