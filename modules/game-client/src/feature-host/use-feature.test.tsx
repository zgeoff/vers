import { expect, mock, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { renderHook } from '@testing-library/react';
import { z } from 'zod';
import { ScreenContext, useFeature } from './use-feature';

function setupTest(connected: boolean) {
  const contract = {
    collect: oc
      .input(z.string())
      .output(z.strictObject({ kind: z.enum(['done', 'gone', 'needs-yes', 'refused']) })),
  };

  const askForNews = mock(() => {});
  const call = mock((_request: object): Promise<unknown> => Promise.resolve({ kind: 'unknown' }));

  const view = renderHook(() => useFeature('counter', contract), {
    wrapper: (props) => (
      <ScreenContext
        value={{
          avatarID: 'sage',
          connected,
          call,
          askForNews,
          payWithYes: () => Promise.resolve({ kind: 'cancelled' }),
        }}
      >
        {props.children}
      </ScreenContext>
    ),
  });

  return { askForNews, call, feature: view.result.current };
}

test('it gives the answer of a call, and asks for news once it is done', async () => {
  const ctx = setupTest(true);

  ctx.call.mockResolvedValue({ kind: 'answered', answer: { kind: 'done' } });

  const answer = await ctx.feature.collect('first');

  expect(answer).toStrictEqual({ kind: 'done' });

  expect(ctx.call.mock.calls).toStrictEqual([
    [{ avatarID: 'sage', feature: 'counter', name: 'collect', input: 'first' }],
  ]);

  expect(ctx.askForNews).toHaveBeenCalledTimes(1);
});

test.each(['refused', 'gone'])('it asks for news after %s', async (kind) => {
  const ctx = setupTest(true);

  ctx.call.mockResolvedValue({ kind: 'answered', answer: { kind } });

  const answer = await ctx.feature.collect('first');

  expect(answer).toStrictEqual({ kind });
  expect(ctx.askForNews).toHaveBeenCalledTimes(1);
});

test('it asks for no news while the call waits for the yes of the player', async () => {
  const ctx = setupTest(true);

  ctx.call.mockResolvedValue({ kind: 'answered', answer: { kind: 'needs-yes' } });

  const answer = await ctx.feature.collect('first');

  expect(answer).toStrictEqual({ kind: 'needs-yes' });
  expect(ctx.askForNews).not.toHaveBeenCalled();
});

test('it hands on an answer that never came, and asks for no news', async () => {
  const ctx = setupTest(true);

  const answer = await ctx.feature.collect('first');

  expect(answer).toStrictEqual({ kind: 'unknown' });
  expect(ctx.askForNews).not.toHaveBeenCalled();
});

test('it sends nothing with no connection', async () => {
  const ctx = setupTest(false);

  const answer = await ctx.feature.collect('first');

  expect(answer).toStrictEqual({ kind: 'unknown' });
  expect(ctx.call).not.toHaveBeenCalled();
});

test.each(['no-such-avatar', 'no-such-call', 'bad-input'])(
  'it throws when the kit answers %s',
  async (kind) => {
    const ctx = setupTest(true);

    ctx.call.mockResolvedValue({ kind });

    await expect(ctx.feature.collect('first')).rejects.toThrow();
  },
);

test('it throws on an answer that the contract does not allow', async () => {
  const ctx = setupTest(true);

  ctx.call.mockResolvedValue({ kind: 'answered', answer: { kind: 'lost' } });

  await expect(ctx.feature.collect('first')).rejects.toThrow();
});
