import { expect, mock, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { renderHook } from '@testing-library/react';
import { z } from 'zod';
import { ScreenProvider } from './screens.generated';
import { useFeature, useScreen } from './use-feature';

test('it refreshes only the calling device after a validated completion', async () => {
  const contract = {
    collect: oc.input(z.string()).output(z.strictObject({ kind: z.literal('done') })),
  };

  const news = mock(() => {});
  let response: unknown = { kind: 'answered', answer: { kind: 'done' } };
  const call = mock(() => Promise.resolve(response));

  const view = renderHook(() => useFeature('counter', contract), {
    wrapper: (props) => (
      <ScreenProvider
        value={{
          hostID: 'first',
          avatarID: 'ada',
          connected: true,
          call,
          askForNews: news,
          payWithYes: () => Promise.resolve({ kind: 'cancelled' }),
        }}
      >
        {props.children}
      </ScreenProvider>
    ),
  });

  const reply = await view.result.current.collect('first');

  expect(reply).toStrictEqual({ kind: 'done' });

  expect(call).toHaveBeenCalledWith({
    avatarID: 'ada',
    feature: 'counter',
    name: 'collect',
    input: 'first',
  });

  response = { kind: 'unknown' };

  const unknownReply = await view.result.current.collect('second');

  expect(unknownReply).toStrictEqual({ kind: 'unknown' });

  for (const kind of ['no-such-avatar', 'no-such-call', 'bad-input']) {
    response = { kind };

    await expect(view.result.current.collect('third')).rejects.toThrow(
      `Feature call refused: ${kind}`,
    );
  }

  expect(news).toHaveBeenCalledTimes(1);
});

test('it keeps the avatar and connection state local to each screen provider', () => {
  const first = setupTest('ada', true);
  const second = setupTest('bea', false);

  first.rerender();

  expect(first.result.current).toMatchObject({ avatarID: 'ada', connected: true });
  expect(second.result.current).toMatchObject({ avatarID: 'bea', connected: false });
});

test.each(['switch', 'return', 'account', 'unmount', 'rerender'])(
  'it refreshes only a still mounted caller after %s',
  async (change) => {
    const response = Promise.withResolvers<unknown>();
    const news = mock(() => {});

    const contract = {
      collect: oc.input(z.string()).output(z.strictObject({ kind: z.literal('done') })),
    };

    let avatarID = 'ada';
    let hostID = 'first';

    const view = renderHook(() => useFeature('counter', contract), {
      wrapper: (props) => (
        <ScreenProvider
          value={{
            hostID,
            avatarID,
            connected: true,
            call: () => response.promise,
            askForNews: news,
            payWithYes: () => Promise.resolve({ kind: 'cancelled' }),
          }}
        >
          {props.children}
        </ScreenProvider>
      ),
    });

    const pending = view.result.current.collect('first');

    if (change === 'unmount') {
      view.unmount();
    } else {
      if (change === 'account') {
        hostID = 'second';
      } else if (change !== 'rerender') {
        avatarID = 'bea';
      }

      view.rerender();

      if (change === 'return') {
        avatarID = 'ada';

        view.rerender();
      }
    }

    response.resolve({ kind: 'answered', answer: { kind: 'done' } });

    const answer = await pending;

    const expected = change === 'rerender' ? 'done' : 'unknown';
    const refreshes = change === 'rerender' ? 1 : 0;

    expect(answer.kind).toBe(expected);
    expect(news).toHaveBeenCalledTimes(refreshes);
  },
);

function setupTest(avatarID: string, connected: boolean) {
  return renderHook(useScreen, {
    wrapper: (props) => (
      <ScreenProvider
        value={{
          hostID: 'first',
          avatarID,
          connected,
          call: () => Promise.resolve({ kind: 'unknown' }),
          askForNews: () => {},
          payWithYes: () => Promise.resolve({ kind: 'cancelled' }),
        }}
      >
        {props.children}
      </ScreenProvider>
    ),
  });
}
