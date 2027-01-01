import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { createFeatureMemory } from '../feature-host/use-feature';
import { ScreenProvider, screens } from '../screens.generated';

function setupTest(avatarID: string, price = 20) {
  const party = { kind: 'avatar', avatarID };

  return {
    key: 'blade',
    moves: [
      { kind: 'burn', from: party, goods: { items: ['blade'], counts: [] } },
      {
        kind: 'give',
        from: { kind: 'faucet', reason: 'bought blade' },
        to: party,
        goods: { items: [], counts: [{ name: 'gold', amount: price }] },
      },
    ],
  };
}

test.each(['cancel', 'reprice', 'reprice-again', 'switch'])(
  'it uses only the registered host for %s',
  async (trial) => {
    const delayed = Promise.withResolvers<void>();
    const settled = Promise.withResolvers<void>();
    const inputs: Array<unknown> = [];
    const promptKind = 'needs-yes';

    const isFinal = <A extends { readonly kind: string }>(
      answer: A,
    ): answer is Exclude<A, { readonly kind: typeof promptKind }> => answer.kind !== promptKind;

    let price = trial === 'reprice' ? 33 : 20;
    const signed: Array<string> = [];
    const calls: Array<string> = [];
    const Page = screens.shop.Page;
    const retained = createFeatureMemory();

    const hosts = (account: string) =>
      ['ada', 'bo'].map((avatarID) => (
        <section key={avatarID} aria-label={avatarID}>
          <ScreenProvider
            value={{
              retained,
              hostID: trial + account + avatarID,
              avatarID,
              connected: true,
              askForNews: () => {
                calls.push(`${avatarID}/news`);
              },
              call: async (request) => {
                calls.push(`${request.avatarID}/${request.name}`);

                if (request.name === 'sell') {
                  inputs.push(request.input);

                  if (trial === 'reprice-again') {
                    price = [33, 41][inputs.length - 1] ?? 52;
                  }

                  if (
                    trial === 'switch' &&
                    calls.filter((name) => name.endsWith('/sell')).length === 1
                  ) {
                    await delayed.promise;
                  }

                  if (signed.includes(avatarID)) {
                    expect(request.input).toStrictEqual({
                      itemID: 'blade',
                      yes: { by: avatarID, signature: avatarID, untilMs: 90_000 },
                    });

                    return {
                      kind: 'answered',
                      answer: {
                        kind: 'done',
                        moved: [
                          {
                            kind: 'count',
                            count: { name: 'gold', amount: price },
                            from: null,
                            to: { kind: 'avatar', avatarID },
                          },
                        ],
                      },
                    };
                  }
                }

                return {
                  kind: 'answered',
                  answer:
                    request.name === 'listOffers'
                      ? { offers: [{ itemID: 'blade', base: 'Iron', price: 20 }], nextID: null }
                      : { kind: 'needs-yes', ask: setupTest(avatarID, price) },
                };
              },
              payWithYes: async (feature, call) => {
                try {
                  const quote = await call(null);

                  if (isFinal(quote)) {
                    return quote;
                  }

                  const received: unknown = quote;

                  expect(received).toStrictEqual({
                    kind: 'needs-yes',
                    ask: setupTest(avatarID, price),
                  });

                  calls.push(`${avatarID}/${feature}`);

                  if (trial === 'cancel') {
                    return { kind: 'cancelled' as const };
                  }

                  const yes = { by: avatarID, signature: avatarID, untilMs: 90_000 };

                  signed.push(avatarID);

                  const answer = await call(yes);

                  if (!isFinal(answer)) {
                    throw new Error('Unexpected quote');
                  }

                  return answer;
                } finally {
                  settled.resolve();
                }
              },
            }}
          >
            <Page />
          </ScreenProvider>
        </section>
      ));

    const client = new QueryClient();

    const screen = (account: string) => (
      <QueryClientProvider client={client}>{hosts(account)}</QueryClientProvider>
    );

    const view = render(screen('first'));
    const bo = within(view.getByRole('region', { name: 'bo' }));

    const button = await bo.findByRole('button', { name: 'Sell Iron' });

    fireEvent.click(button);

    if (trial === 'switch') {
      view.rerender(screen('other'));

      await bo.findByText('Iron · 20 gold');

      view.rerender(screen('first'));

      await bo.findByText('Iron · 20 gold');

      await act(async () => {
        delayed.resolve();

        await settled.promise;
      });

      expect(calls.filter((name) => name === 'bo/sell')).toHaveLength(2);
      expect(signed).toStrictEqual([]);
      expect(calls).not.toContain('bo/shop');

      return;
    }

    if (trial === 'reprice-again') {
      for (const amount of [41, 52]) {
        await bo.findByText(`Iron · ${amount} gold`);

        expect(signed).toStrictEqual([]);

        fireEvent.click(bo.getByRole('button', { name: 'Sell Iron' }));
      }

      await bo.findByText('Item sold for 52 gold.');

      expect(signed).toStrictEqual(['bo']);
      expect(inputs).toHaveLength(6);

      expect(inputs.slice(0, 5)).toStrictEqual(
        Array.from({ length: 5 }, () => ({ itemID: 'blade', yes: null })),
      );

      return;
    }

    if (trial === 'reprice') {
      for (const avatarID of ['bo', 'ada']) {
        const region = within(view.getByRole('region', { name: avatarID }));

        if (avatarID === 'ada') {
          fireEvent.click(region.getByRole('button', { name: 'Sell Iron' }));
        }

        await region.findByText('Iron · 33 gold');

        expect(calls).not.toContain(`${avatarID}/shop`);

        fireEvent.click(region.getByRole('button', { name: 'Sell Iron' }));

        await region.findByText('Item sold for 33 gold.');

        expect(calls).toContain(`${avatarID}/news`);
      }

      expect(signed).toStrictEqual(['bo', 'ada']);

      return;
    }

    const message = await bo.findByText('Sale cancelled.');

    expect(message).toBeInTheDocument();
    expect(calls.filter((name) => name.endsWith('/sell'))).toStrictEqual(['bo/sell']);
    expect(calls.filter((name) => name.endsWith('/shop'))).toStrictEqual(['bo/shop']);
  },
);

test.each(['committed', 'unresolved', 'not-wanted', 'late', 'absent', 'signed-reprice'])(
  'it checks the %s sale before pricing on remount',
  async (trial) => {
    const consent = Promise.withResolvers<void>();
    let confirmations = 0;
    const Page = screens.shop.Page;
    const promptKind = 'needs-yes';

    const isFinal = <A extends { readonly kind: string }>(
      answer: A,
    ): answer is Exclude<A, { readonly kind: typeof promptKind }> => answer.kind !== promptKind;

    const delayed = Promise.withResolvers<unknown>();
    const lookupStarted = Promise.withResolvers<void>();
    const lookupReply = Promise.withResolvers<unknown>();
    const ask = setupTest('ada');
    const yes = { by: 'ada', signature: 'approved', untilMs: 90_000 };
    const renewed = { ...yes, signature: 'renewed', untilMs: 120_000 };
    const sales: Array<unknown> = [];
    const news = mock(() => {});
    const calls: Array<string> = [];

    const receipt = {
      kind: 'done',
      moved: [
        { kind: 'item', itemID: 'blade', from: { kind: 'avatar', avatarID: 'ada' }, to: null },
        {
          kind: 'count',
          count: { name: 'gold', amount: 20 },
          from: null,
          to: { kind: 'avatar', avatarID: 'ada' },
        },
      ],
    };

    const retained = createFeatureMemory();

    const host: ComponentProps<typeof ScreenProvider>['value'] = {
      ...(trial === 'absent' ? {} : { retained }),
      hostID: trial,
      avatarID: 'ada',
      connected: true,
      askForNews: news,
      call: (request) => {
        calls.push(request.name);

        if (request.name === 'listOffers') {
          return Promise.resolve({
            kind: 'answered',
            answer: {
              offers:
                sales.length > 0
                  ? []
                  : [
                      { itemID: 'blade', base: 'Iron', price: 20 },
                      { itemID: 'axe', base: 'Steel', price: 30 },
                    ],
              nextID: null,
            },
          });
        }

        sales.push(request.input);

        if (sales.length === 1) {
          return Promise.resolve({ kind: 'answered', answer: { kind: 'needs-yes', ask } });
        }

        if (trial === 'signed-reprice' && sales.length > 5) {
          const terms = setupTest('ada', 33);

          return Promise.resolve({ kind: 'answered', answer: { kind: 'needs-yes', ask: terms } });
        }

        if (trial === 'absent' && (sales.length === 6 || sales.length === 7)) {
          return Promise.resolve({ kind: 'answered', answer: { kind: 'needs-yes', ask } });
        }

        if (trial === 'late') {
          if (sales.length === 2) {
            return delayed.promise;
          }

          if (sales.length === 3) {
            lookupStarted.resolve();

            return lookupReply.promise;
          }

          if (sales.length === 4) {
            return Promise.resolve({ kind: 'answered', answer: { kind: 'needs-yes', ask } });
          }

          return Promise.resolve({ kind: 'answered', answer: receipt });
        }

        if (trial === 'not-wanted' && sales.length > 5) {
          return Promise.resolve({ kind: 'answered', answer: { kind: 'not-wanted' } });
        }

        if (trial === 'unresolved' && sales.length >= 7) {
          const terms = setupTest('ada');

          if (sales.length === 7) {
            terms.key = 'different';
          }

          return Promise.resolve({ kind: 'answered', answer: { kind: 'needs-yes', ask: terms } });
        }

        if (sales.length <= 5 || trial === 'unresolved') {
          return Promise.resolve({ kind: 'unknown' });
        }

        return Promise.resolve({ kind: 'answered', answer: receipt });
      },
      payWithYes: async (feature, call) => {
        expect(feature).toBe('shop');

        const quote = await call(null);

        if (isFinal(quote)) {
          return quote;
        }

        const received: unknown = quote;

        expect(received).toStrictEqual({
          kind: 'needs-yes',
          ask: trial === 'signed-reprice' && confirmations > 0 ? setupTest('ada', 33) : ask,
        });

        confirmations += 1;

        if (trial === 'committed') {
          await consent.promise;
        }

        if (confirmations > 1 && trial !== 'absent') {
          return { kind: 'cancelled' as const };
        }

        const proof = confirmations === 1 ? yes : renewed;

        let answer = await call(proof);

        for (let retry = 0; retry < 3 && answer.kind === 'unknown'; retry += 1) {
          answer = await call(proof);
        }

        if (!isFinal(answer)) {
          throw new Error('Unexpected second prompt');
        }

        return answer;
      },
    };

    const initial = new QueryClient();

    const mount = () => (
      <QueryClientProvider client={initial}>
        <ScreenProvider value={{ ...host }}>
          <Page />
        </ScreenProvider>
      </QueryClientProvider>
    );

    const view = render(mount());

    const button = await view.findByRole('button', { name: 'Sell Iron' });

    const rival = trial === 'committed' ? render(mount()) : undefined;

    const other = rival
      ? await within(rival.container).findByRole('button', { name: 'Sell Steel' })
      : undefined;

    const simultaneous = trial === 'committed' ? render(mount()) : undefined;

    const same = simultaneous
      ? await within(simultaneous.container).findByRole('button', { name: 'Sell Iron' })
      : undefined;

    fireEvent.click(button);

    if (simultaneous && same) {
      await waitFor(() => {
        expect(confirmations).toBe(1);
      });

      fireEvent.click(same);

      await within(simultaneous.container).findByRole('button', { name: 'Check sale' });

      expect(confirmations).toBe(1);
      expect(sales).toHaveLength(1);

      simultaneous.unmount();
      consent.resolve();
    }

    if (rival && other) {
      await within(view.container).findByText('Sale pending. The result is still unknown.');

      const slot = retained(trial, 'ada', 'shop');
      const original = structuredClone(slot.value);

      expect(original).toStrictEqual({
        offer: { itemID: 'blade', base: 'Iron', price: 20 },
        terms: JSON.stringify(ask),
        submitted: true,
      });

      expect(retained(trial, 'ada', 'avatars').value).toBeUndefined();
      expect(createFeatureMemory()(trial, 'ada', 'shop').value).toBeUndefined();

      fireEvent.click(other);

      await within(rival.container).findByRole('button', { name: 'Check sale' });

      expect(slot.value).toStrictEqual(original);
      expect(confirmations).toBe(1);
      expect(sales).toHaveLength(5);

      rival.unmount();
    }

    if (trial === 'late') {
      await waitFor(() => {
        expect(sales).toHaveLength(2);
      });

      view.unmount();

      const restart = render(mount());

      await lookupStarted.promise;

      lookupReply.resolve({ kind: 'answered', answer: { kind: 'needs-yes', ask } });

      const retry = await restart.findByRole('button', { name: 'Sell Iron' });

      fireEvent.click(retry);

      const check = await restart.findByRole('button', { name: 'Check sale' });

      delayed.resolve({ kind: 'answered', answer: receipt });
      fireEvent.click(check);

      await restart.findByText('Item sold for 20 gold.');

      expect(news).toHaveBeenCalledTimes(1);

      expect(sales.slice(2)).toStrictEqual(
        Array.from({ length: 3 }, () => ({ itemID: 'blade', yes: null })),
      );

      return;
    }

    view.rerender(mount());

    const message = await view.findByText('Sale pending. The result is still unknown.');

    expect(message).toBeInTheDocument();
    expect(news).not.toHaveBeenCalled();

    view.unmount();

    calls.length = 0;

    const fresh = await import('./shop-page.tsx?fresh');

    expect(fresh.ShopPage).not.toBe(Page);

    const renamed = { ...host, displayName: 'Renamed' };

    const reopened = render(
      <QueryClientProvider client={new QueryClient()}>
        <ScreenProvider value={renamed}>
          <fresh.ShopPage />
        </ScreenProvider>
      </QueryClientProvider>,
    );

    if (trial === 'signed-reprice') {
      await reopened.findByText('Iron · 33 gold');

      expect(confirmations).toBe(1);

      fireEvent.click(reopened.getByRole('button', { name: 'Sell Iron' }));

      await reopened.findByText('Sale cancelled.');

      expect(confirmations).toBe(2);

      expect(sales.slice(5)).toStrictEqual(
        Array.from({ length: 2 }, () => ({ itemID: 'blade', yes: null })),
      );

      return;
    }

    if (trial === 'absent') {
      const retry = await reopened.findByRole('button', { name: 'Sell Iron' });

      expect(calls).toStrictEqual(['sell']);
      expect(confirmations).toBe(1);
      expect(reopened.getByText('Iron · 20 gold')).toBeInTheDocument();

      fireEvent.click(retry);

      await reopened.findByText('Nothing to sell.');

      expect(reopened.getByRole('status')).toHaveTextContent('Item sold for 20 gold.');

      expect(reopened.getByRole('region', { name: 'Shop' })).toHaveTextContent(
        /Item sold for 20 gold\.\s*Nothing to sell\.\s*Return to Activity to find more gear\./u,
      );

      expect(confirmations).toBe(2);
      expect(news).toHaveBeenCalledTimes(1);

      expect(sales).toStrictEqual([
        { itemID: 'blade', yes: null },
        ...Array.from({ length: 4 }, () => ({ itemID: 'blade', yes })),
        { itemID: 'blade', yes: null },
        { itemID: 'blade', yes: null },
        { itemID: 'blade', yes: renewed },
      ]);

      reopened.rerender(
        <QueryClientProvider client={new QueryClient()}>
          <ScreenProvider value={{ ...host, hostID: 'other-account' }}>
            <Page />
          </ScreenProvider>
        </QueryClientProvider>,
      );

      await reopened.findByText('Nothing to sell.');

      expect(reopened.queryByText('Item sold for 20 gold.')).toBeNull();

      return;
    }

    if (trial === 'unresolved') {
      const check = await reopened.findByRole('button', { name: 'Check sale' });

      expect(calls).toStrictEqual(['sell']);
      expect(confirmations).toBe(1);

      const client = new QueryClient();

      const screen = (hostID: string, avatarID: string) => (
        <QueryClientProvider client={client}>
          <ScreenProvider value={{ ...host, hostID, avatarID }}>
            <Page />
          </ScreenProvider>
        </QueryClientProvider>
      );

      fireEvent.click(check);

      await reopened.findByRole('button', { name: 'Check sale' });

      expect(calls).toStrictEqual(['sell', 'sell']);

      reopened.rerender(screen('other', 'ada'));

      await reopened.findByText('Nothing to sell.');

      reopened.rerender(screen(trial, 'bea'));

      await reopened.findByText('Nothing to sell.');

      reopened.rerender(screen(trial, 'ada'));

      const retry = await reopened.findByRole('button', { name: 'Sell Iron' });

      reopened.rerender(screen(trial, 'ada'));

      expect(reopened.getByText('Iron · 20 gold')).toBeInTheDocument();
      expect(confirmations).toBe(1);

      fireEvent.click(retry);

      await reopened.findByRole('button', { name: 'Check sale' });

      expect(confirmations).toBe(2);
      expect(calls).toStrictEqual(['sell', 'sell', 'listOffers', 'listOffers', 'sell', 'sell']);

      expect(sales.slice(5)).toStrictEqual(
        Array.from({ length: 4 }, () => ({ itemID: 'blade', yes: null })),
      );

      return;
    }

    if (trial === 'not-wanted') {
      await reopened.findByText('The shop does not buy this item.');

      expect(news).not.toHaveBeenCalled();

      return;
    }

    await reopened.findByText('Item sold for 20 gold.');

    expect(calls[0]).toBe('sell');
    expect(news).toHaveBeenCalledTimes(1);

    const lookup = { itemID: 'blade', yes: null };
    const approved = { itemID: 'blade', yes };

    expect(sales).toStrictEqual([lookup, approved, approved, approved, approved, lookup]);
  },
);

test.each(
  ['list', 'sell', 'check'].flatMap((phase) =>
    ['bad-input', 'no-such-avatar', 'no-such-call', 'unknown'].map((kind) => ({ phase, kind })),
  ),
)('it handles %o on the registered shop page', async (trial) => {
  const phase = trial.phase;
  const kind = trial.kind;

  const client = new QueryClient();

  const id = `${phase}-${kind}`;
  const calls: Array<string> = [];
  const promptKind = 'needs-yes';

  const isFinal = <T extends { kind: string }>(
    answer: T,
  ): answer is Exclude<T, { kind: typeof promptKind }> => answer.kind !== promptKind;

  const container = document.createElement('div');
  const view = within(container);

  // the game shows an error of a screen in the same way
  const root = createRoot(container, {
    onUncaughtError: (error) => {
      root.render(<div role="alert">{error instanceof Error && error.message}</div>);
    },
  });

  document.body.append(container);

  const page = (
    <QueryClientProvider client={client}>
      <ScreenProvider
        value={{
          hostID: id,
          avatarID: id,
          connected: true,
          askForNews: () => {},
          call: (request) => {
            calls.push(request.name);

            if (request.name === 'listOffers' && phase !== 'list') {
              return Promise.resolve({
                kind: 'answered',
                answer: {
                  offers: [{ itemID: 'blade', base: 'Iron', price: 20 }],
                  nextID: null,
                },
              });
            }

            if (phase === 'check' && calls.length === 2) {
              return Promise.resolve({ kind: 'unknown' });
            }

            return Promise.resolve({ kind });
          },
          payWithYes: async (_, call) => {
            const result = await call(null);

            if (!isFinal(result)) {
              throw new Error('Unexpected quote');
            }

            return result;
          },
        }}
      >
        <screens.shop.Page />
      </ScreenProvider>
    </QueryClientProvider>
  );

  act(() => {
    root.render(page);
  });

  try {
    const expected = ['listOffers'];

    if (phase !== 'list') {
      const sell = await view.findByRole('button', { name: 'Sell Iron' });

      fireEvent.click(sell);
      expected.push('sell');
    }

    if (phase === 'check') {
      const check = await view.findByRole('button', { name: 'Check sale' });

      fireEvent.click(check);
      expected.push('sell');
    }

    if (kind === 'unknown') {
      const message =
        phase === 'list' ? 'Offers unavailable.' : 'Sale pending. The result is still unknown.';

      await view.findByText(message);
    } else {
      const alert = await view.findByRole('alert');

      expect(alert.textContent).toBe(`Feature call refused: ${kind}`);
      expect(view.queryByRole('button', { name: 'Check sale' })).toBeNull();
    }

    expect(calls).toStrictEqual(expected);
  } finally {
    act(() => {
      root.unmount();
    });

    container.remove();
    client.clear();
  }
});
