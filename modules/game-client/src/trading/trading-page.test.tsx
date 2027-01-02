import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs } from '@vers/device-contract';
import type { FeatureAnswer } from '@vers/feature-contract';
import { systemClock } from '@zgeoff/std';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { setDeviceStatus } from '../device/state/set-device-status';
import { FeatureHost } from '../feature-host/feature-host';
import type { OwnedRow } from '../live/items/types';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildMockItem } from '../test-utils/build-mock-item';
import { buildStubParts } from '../test-utils/build-stub-parts';
import { createStubDevice } from '../test-utils/create-stub-device';
import { TradingPage } from './trading-page';

type Call = DeviceInputs['server']['callFeature'];

interface TradingOptions {
  readonly economy?: string;
  readonly gear?: ReadonlyArray<OwnedRow>;

  // what the game says of the player's gold each time, in turn. The last one stays
  readonly gold?: ReadonlyArray<number>;

  // what the features service answers to each call by its name, in turn. The last one stays
  readonly answers: Readonly<Record<string, ReadonlyArray<FeatureAnswer>>>;
}

// an avatar with 100 gold, at noon
function setupTest(options: TradingOptions) {
  const answers = new Map(
    Object.entries(options.answers).map(([name, listed]) => [name, [...listed]]),
  );

  const callFeature = mock((call: Call) => {
    const listed = answers.get(call.input.name) ?? [];
    const answer = listed.length > 1 ? listed.shift() : listed[0];

    return Promise.resolve({
      kind: 'answered' as const,
      value: answer ?? { kind: 'unknown' as const },
    });
  });

  const gold = [...(options.gold ?? [100])];

  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      callFeature,
      signYes: () =>
        Promise.resolve({
          kind: 'answered',
          value: { by: 'sage', untilMs: 1, signature: 'signed' },
        }),
      readNames: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            items: [{ item: buildMockItem({ id: 'axe', rarity: 'rare' }), ownerName: 'Rowan' }],
            avatars: [],
            crafts: [],
          },
        }),
      readGoods: () => {
        const amount = (gold.length > 1 ? gold.shift() : gold[0]) ?? 0;

        return Promise.resolve({
          kind: 'answered',
          value: {
            account: {
              economy: options.economy ?? 'trade',
              counts: [{ name: 'gold', amount, grantID: 'grant' }],
              changeNumber: 1,
            },
            gear: [...(options.gear ?? [])],
          },
        });
      },
    },
  });

  setActiveAvatar('sage');

  const clock = { ...systemClock, now: () => 1_000_000, sleep: () => Promise.resolve() };

  const page = render(
    <GamePartsContext value={buildStubParts({ device: stub.device, clock })}>
      <QueryClientProvider client={new QueryClient()}>
        <FeatureHost feature={{ name: 'trading', title: 'Market' }}>
          <TradingPage />
        </FeatureHost>
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const listCalls = (name: string) =>
    callFeature.mock.calls.flatMap(([call]) =>
      call.input.name === name ? [call.input.input] : [],
    );

  return { page, listCalls };
}

test('it shows what other players sell, and for how much and how long', async () => {
  const axe = buildMockItem({ id: 'axe', rarity: 'rare' });

  const ctx = setupTest({
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [
        {
          kind: 'answered',
          answer: {
            offers: [{ listingID: 'rowan/axe/1', item: axe, price: 60, endsAtMs: 8_200_000 }],
            nextID: null,
          },
        },
      ],
    },
  });

  const offers = await ctx.page.findByRole('region', { name: 'For sale by other players' });

  const entry = within(offers).getByRole('listitem');

  expect(entry).toHaveTextContent('rare Rusty sword+2 damage60 gold, 2 h leftBuy');
});

test('it offers no way to buy what the player has too little gold for', async () => {
  const axe = buildMockItem({ id: 'axe', rarity: 'rare' });

  const ctx = setupTest({
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [
        {
          kind: 'answered',
          answer: {
            offers: [{ listingID: 'rowan/axe/1', item: axe, price: 101, endsAtMs: 8_200_000 }],
            nextID: null,
          },
        },
      ],
    },
  });

  await ctx.page.findByText('You need more gold');

  expect(ctx.page.queryByRole('button', { name: /^Buy/u })).not.toBeInTheDocument();
});

test('it names the seller before the player agrees to buy', async () => {
  const axe = buildMockItem({ id: 'axe', rarity: 'rare' });

  const ctx = setupTest({
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [
        {
          kind: 'answered',
          answer: {
            offers: [{ listingID: 'rowan/axe/1', item: axe, price: 60, endsAtMs: 8_200_000 }],
            nextID: null,
          },
        },
        { kind: 'answered', answer: { offers: [], nextID: null } },
      ],
      buy: [
        {
          kind: 'answered',
          answer: {
            kind: 'needs-yes',
            ask: {
              key: 'rowan/axe/1/sage',
              moves: [
                {
                  kind: 'sell',
                  holdID: 'rowan/axe/1',
                  itemID: 'axe',
                  to: 'sage',
                  price: { name: 'gold', amount: 60 },
                },
              ],
            },
          },
        },
        { kind: 'answered', answer: { kind: 'done', moved: [] } },
      ],
    },
  });

  const buy = await ctx.page.findByRole('button', { name: 'Buy rare Rusty sword' });

  await userEvent.click(buy);
  await ctx.page.findByText('Rowan sells rare Rusty sword.');
  await userEvent.click(ctx.page.getByRole('button', { name: 'Agree' }));
  await ctx.page.findByText('You bought rare Rusty sword for 60 gold.');
  await ctx.page.findByText('Nobody else sells anything now.');

  expect(ctx.listCalls('buy')).toStrictEqual([
    { listingID: 'rowan/axe/1', yes: null },
    { listingID: 'rowan/axe/1', yes: { by: 'sage', untilMs: 1, signature: 'signed' } },
  ]);
});

test('it takes the way to buy back once the game refuses a purchase for too little gold', async () => {
  const axe = buildMockItem({ id: 'axe', rarity: 'rare' });

  const ctx = setupTest({
    gold: [100, 40],
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [
        {
          kind: 'answered',
          answer: {
            offers: [{ listingID: 'rowan/axe/1', item: axe, price: 60, endsAtMs: 8_200_000 }],
            nextID: null,
          },
        },
      ],
      buy: [{ kind: 'answered', answer: { kind: 'refused', why: 'too-little' } }],
    },
  });

  const buy = await ctx.page.findByRole('button', { name: 'Buy rare Rusty sword' });

  await userEvent.click(buy);
  await ctx.page.findByText("You don't have enough gold for rare Rusty sword.");
  await ctx.page.findByText('You need more gold');

  expect(ctx.page.queryByRole('button', { name: /^Buy/u })).not.toBeInTheDocument();
});

test('it lists an item at the price that the player types', async () => {
  const ctx = setupTest({
    gear: [{ kind: 'free', item: buildMockItem() }],
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
      putUp: [
        {
          kind: 'answered',
          answer: {
            kind: 'needs-yes',
            ask: {
              key: 'sage/sword/1',
              moves: [
                {
                  kind: 'hold',
                  holdID: 'sage/sword/1',
                  owner: { kind: 'avatar', avatarID: 'sage' },
                  itemID: 'sword',
                  terms: [{ kind: 'sell', to: 'anyone', for: { name: 'gold', amount: 75 } }],
                },
              ],
            },
          },
        },
        { kind: 'answered', answer: { kind: 'done', moved: [] } },
      ],
    },
  });

  const sell = await ctx.page.findByRole('button', { name: 'Sell Common Rusty sword' });

  await userEvent.click(sell);

  const price = await ctx.page.findByLabelText('Price in gold');

  await userEvent.type(price, '75');
  await userEvent.click(ctx.page.getByRole('button', { name: 'Put up for sale' }));
  await ctx.page.findByText('Common Rusty sword is set aside, for sale at 75 gold.');
  await userEvent.click(ctx.page.getByRole('button', { name: 'Agree' }));
  await ctx.page.findByText(/^Common Rusty sword is for sale at 75 gold for a day\./u);

  expect(ctx.listCalls('putUp')).toStrictEqual([
    { itemID: 'sword', price: 75, yes: null },
    { itemID: 'sword', price: 75, yes: { by: 'sage', untilMs: 1, signature: 'signed' } },
  ]);
});

test.each([{ typed: '0' }, { typed: '1.5' }, { typed: 'lots' }])(
  'it asks again for a price after $typed',
  async (row) => {
    const ctx = setupTest({
      gear: [{ kind: 'free', item: buildMockItem() }],
      answers: {
        readMine: [{ kind: 'answered', answer: { listings: [] } }],
        browse: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
      },
    });

    const sell = await ctx.page.findByRole('button', { name: 'Sell Common Rusty sword' });

    await userEvent.click(sell);

    const price = await ctx.page.findByLabelText('Price in gold');

    await userEvent.type(price, row.typed);
    await userEvent.click(ctx.page.getByRole('button', { name: 'Put up for sale' }));
    await ctx.page.findByText('A price is a whole number of gold, 1 or more');

    expect(ctx.listCalls('putUp')).toStrictEqual([]);
  },
);

test.each([
  { state: 'open', text: '60 gold, 2 h left' },
  { state: 'sold', text: 'Sold for 60 gold' },
  { state: 'ran-out', text: 'Nobody bought it at 60 gold. You have it back.' },
  { state: 'closed', text: 'It was taken down. You have it back.' },
])('it tells a seller where a listing that is $state stands', async (row) => {
  const ctx = setupTest({
    answers: {
      readMine: [
        {
          kind: 'answered',
          answer: {
            listings: [
              {
                listingID: 'sage/sword/1',
                item: buildMockItem(),
                price: 60,
                endsAtMs: 8_200_000,
                state: row.state,
              },
            ],
          },
        },
      ],
      browse: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
    },
  });

  const listings = await ctx.page.findByRole('region', { name: 'Your listings' });

  expect(within(listings).getByText(row.text)).toBeInTheDocument();
});

test('it takes a listing back', async () => {
  const ctx = setupTest({
    answers: {
      readMine: [
        {
          kind: 'answered',
          answer: {
            listings: [
              {
                listingID: 'sage/sword/1',
                item: buildMockItem(),
                price: 60,
                endsAtMs: 8_200_000,
                state: 'open',
              },
            ],
          },
        },
        { kind: 'answered', answer: { listings: [] } },
      ],
      browse: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
      takeBack: [{ kind: 'answered', answer: { kind: 'done' } }],
    },
  });

  const takeBack = await ctx.page.findByRole('button', { name: 'Take back Common Rusty sword' });

  await userEvent.click(takeBack);
  await ctx.page.findByText('You took Common Rusty sword back.');

  await waitFor(() => {
    expect(ctx.page.queryByRole('region', { name: 'Your listings' })).not.toBeInTheDocument();
  });

  expect(ctx.listCalls('takeBack')).toStrictEqual([{ listingID: 'sage/sword/1' }]);
});

test('it keeps a way to check a purchase that got no answer', async () => {
  const axe = buildMockItem({ id: 'axe', rarity: 'rare' });
  const unknown = { kind: 'unknown' as const };

  const ctx = setupTest({
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [
        {
          kind: 'answered',
          answer: {
            offers: [{ listingID: 'rowan/axe/1', item: axe, price: 60, endsAtMs: 8_200_000 }],
            nextID: null,
          },
        },
        { kind: 'answered', answer: { offers: [], nextID: null } },
      ],
      buy: [
        {
          kind: 'answered',
          answer: {
            kind: 'needs-yes',
            ask: {
              key: 'rowan/axe/1/sage',
              moves: [
                {
                  kind: 'sell',
                  holdID: 'rowan/axe/1',
                  itemID: 'axe',
                  to: 'sage',
                  price: { name: 'gold', amount: 60 },
                },
              ],
            },
          },
        },

        // the first try and its three retries
        unknown,
        unknown,
        unknown,
        unknown,
        { kind: 'answered', answer: { kind: 'done', moved: [] } },
      ],
    },
  });

  const buy = await ctx.page.findByRole('button', { name: 'Buy rare Rusty sword' });

  await userEvent.click(buy);
  await ctx.page.findByText('Rowan sells rare Rusty sword.');
  await userEvent.click(ctx.page.getByRole('button', { name: 'Agree' }));

  const check = await ctx.page.findByRole('button', { name: 'Check rare Rusty sword' });

  await userEvent.click(check);
  await ctx.page.findByText('You bought rare Rusty sword for 60 gold.');

  expect(ctx.page.queryByRole('button', { name: /^Check/u })).not.toBeInTheDocument();
});

test('it keeps a way to check an item that was taken back with no answer', async () => {
  const ctx = setupTest({
    answers: {
      readMine: [
        {
          kind: 'answered',
          answer: {
            listings: [
              {
                listingID: 'sage/sword/1',
                item: buildMockItem(),
                price: 60,
                endsAtMs: 8_200_000,
                state: 'open',
              },
            ],
          },
        },
      ],
      browse: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
      takeBack: [{ kind: 'unknown' }, { kind: 'answered', answer: { kind: 'done' } }],
    },
  });

  const takeBack = await ctx.page.findByRole('button', { name: 'Take back Common Rusty sword' });

  await userEvent.click(takeBack);
  await ctx.page.findByText(/so you may have Common Rusty sword back\./u);
  await userEvent.click(ctx.page.getByRole('button', { name: 'Check Common Rusty sword' }));

  const message = await ctx.page.findByText('You took Common Rusty sword back.');

  expect(message).toBeInTheDocument();
});

test('it tells a self-found avatar that it cannot trade, and asks the market nothing', async () => {
  const ctx = setupTest({ economy: 'sage', answers: {} });

  await ctx.page.findByText(/so it can't trade with other players/u);

  expect([ctx.listCalls('readMine'), ctx.listCalls('browse')]).toStrictEqual([[], []]);
});

test('it says so when the market gives no answer', async () => {
  const ctx = setupTest({ answers: {} });

  const message = await ctx.page.findByText(/^The market could not be reached/u);

  expect(message).toBeInTheDocument();
});

test('it says that it needs a connection while the device is offline', async () => {
  const ctx = setupTest({
    answers: {
      readMine: [{ kind: 'answered', answer: { listings: [] } }],
      browse: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
    },
  });

  await ctx.page.findByText('Nobody else sells anything now.');

  act(() => {
    setDeviceStatus({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    });
  });

  const message = await ctx.page.findByText(/^The market needs a connection/u);

  expect(message).toBeInTheDocument();
});
