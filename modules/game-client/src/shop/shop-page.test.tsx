import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, ShownAvatar } from '@vers/device-contract';
import type { featureAnswerSchema } from '@vers/feature-contract';
import { systemClock } from '@zgeoff/std';
import type { z } from 'zod';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { setDeviceStatus } from '../device/state/set-device-status';
import { FeatureHost } from '../feature-host/feature-host';
import type { OwnedRow } from '../live/items/types';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildMockItem } from '../test-utils/build-mock-item';
import { buildStubParts } from '../test-utils/build-stub-parts';
import { createStubDevice } from '../test-utils/create-stub-device';
import { ShopPage } from './shop-page';

type Call = DeviceInputs['server']['callFeature'];

type FeatureAnswer = z.infer<typeof featureAnswerSchema>;

interface ShopOptions {
  readonly avatar: ShownAvatar;
  readonly gear: ReadonlyArray<OwnedRow>;
  readonly gold?: number;

  // what the features service answers to each call, in turn
  readonly answers: ReadonlyArray<FeatureAnswer>;
}

function setupTest(options: ShopOptions) {
  const answers = [...options.answers];

  const callFeature = mock((_call: Call) =>
    Promise.resolve({
      kind: 'answered' as const,
      value: answers.shift() ?? { kind: 'unknown' as const },
    }),
  );

  let changeNumber = 0;

  const stub = createStubDevice(options.avatar, {
    server: {
      callFeature,
      signYes: () =>
        Promise.resolve({
          kind: 'answered',
          value: { by: 'sage', untilMs: 1, signature: 'signed' },
        }),

      // each read finds that the goods changed
      readGoods: () => {
        changeNumber += 1;

        return Promise.resolve({
          kind: 'answered',
          value: {
            account: {
              economy: 'trade',
              counts: [{ name: 'gold', amount: options.gold ?? 0, grantID: 'grant' }],
              changeNumber,
            },
            gear: [...options.gear],
          },
        });
      },
    },
  });

  setActiveAvatar('sage');

  // the waits between two tries of a lost sale pass at once
  const clock = { ...systemClock, sleep: () => Promise.resolve() };

  const page = render(
    <GamePartsContext value={buildStubParts({ device: stub.device, clock })}>
      <QueryClientProvider client={new QueryClient()}>
        <FeatureHost feature={{ name: 'shop', title: 'Shop' }}>
          <ShopPage />
        </FeatureHost>
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const listCalls = () =>
    callFeature.mock.calls.map((call) => ({
      name: call[0].input.name,
      input: call[0].input.input,
    }));

  return { page, listCalls };
}

test('it tells two swords apart, with the price of each, and leaves out what it does not buy', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [
      { kind: 'free', item: buildMockItem() },
      { kind: 'free', item: buildMockItem({ id: 'finer', rarity: 'rare' }) },
      { kind: 'free', item: buildMockItem({ id: 'unwanted', rarity: 'cursed' }) },
    ],
    answers: [
      {
        kind: 'answered',
        answer: {
          offers: [
            { itemID: 'sword', base: 'rusty-sword', price: 20 },
            { itemID: 'finer', base: 'rusty-sword', price: 25 },
          ],
          nextID: null,
        },
      },
    ],
  });

  const entries = await ctx.page.findAllByRole('listitem');

  const texts = entries.map((entry) => entry.textContent);

  expect(texts).toIncludeSameMembers([
    'Common Rusty sword+2 damage20 goldSell',
    'rare Rusty sword+2 damage25 goldSell',
  ]);
});

test('it shows how much gold the player has, and no other counted thing', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [],
    gold: 1200,
    answers: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
  });

  const amounts = await ctx.page.findAllByRole('definition');

  expect(amounts.map((amount) => amount.textContent)).toStrictEqual(['1,200']);
});

test('it still shows the gold when the prices cannot load', async () => {
  const ctx = setupTest({ avatar: buildMockAvatar(), gear: [], gold: 1200, answers: [] });

  await ctx.page.findByText(/^The shop could not be reached/u);

  expect(ctx.page.getByRole('definition').textContent).toBe('1,200');
});

test('it reads every page of offers', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [
      { kind: 'free', item: buildMockItem() },
      { kind: 'free', item: buildMockItem({ id: 'second' }) },
    ],
    answers: [
      {
        kind: 'answered',
        answer: {
          offers: [{ itemID: 'sword', base: 'rusty-sword', price: 20 }],
          nextID: 'sword',
        },
      },
      {
        kind: 'answered',
        answer: {
          offers: [{ itemID: 'second', base: 'rusty-sword', price: 20 }],
          nextID: null,
        },
      },
    ],
  });

  const entries = await ctx.page.findAllByRole('listitem');

  expect(entries).toHaveLength(2);

  expect(ctx.listCalls()).toStrictEqual([
    { name: 'listOffers', input: { afterID: null } },
    { name: 'listOffers', input: { afterID: 'sword' } },
  ]);
});

test('it sells an item once the player agrees, and asks for the offers again', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [{ kind: 'free', item: buildMockItem() }],
    answers: [
      {
        kind: 'answered',
        answer: {
          offers: [{ itemID: 'sword', base: 'rusty-sword', price: 20 }],
          nextID: null,
        },
      },
      {
        kind: 'answered',
        answer: {
          kind: 'needs-yes',
          ask: {
            key: 'sword',
            moves: [
              {
                kind: 'burn',
                from: { kind: 'avatar', avatarID: 'sage' },
                goods: { items: ['sword'], counts: [] },
              },
              {
                kind: 'give',
                from: { kind: 'faucet', reason: 'bought sword' },
                to: { kind: 'avatar', avatarID: 'sage' },
                goods: { items: [], counts: [{ name: 'gold', amount: 20 }] },
              },
            ],
          },
        },
      },
      {
        kind: 'answered',
        answer: {
          kind: 'done',
          moved: [
            {
              kind: 'count',
              count: { name: 'gold', amount: 20 },
              from: null,
              to: { kind: 'avatar', avatarID: 'sage' },
            },
          ],
        },
      },
      { kind: 'answered', answer: { offers: [], nextID: null } },
    ],
  });

  const sell = await ctx.page.findByRole('button', { name: 'Sell Common Rusty sword' });

  await userEvent.click(sell);

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  await userEvent.click(agree);
  await ctx.page.findByText('Sold Common Rusty sword for 20 gold.');
  await ctx.page.findByText(/^Nothing to sell/u);

  expect(ctx.listCalls()).toStrictEqual([
    { name: 'listOffers', input: { afterID: null } },
    { name: 'sell', input: { itemID: 'sword', yes: null } },
    {
      name: 'sell',
      input: { itemID: 'sword', yes: { by: 'sage', untilMs: 1, signature: 'signed' } },
    },
    { name: 'listOffers', input: { afterID: null } },
  ]);
});

test('it keeps a way to check a sale with no answer, once the item has left the list', async () => {
  const unknown = { kind: 'unknown' as const };

  const ctx = setupTest({
    avatar: buildMockAvatar({ gear: { worn: { weapon: 'finer' } } }),
    gear: [
      { kind: 'free', item: buildMockItem() },
      { kind: 'free', item: buildMockItem({ id: 'finer', rarity: 'rare' }) },
    ],
    answers: [
      {
        kind: 'answered',
        answer: {
          offers: [
            { itemID: 'sword', base: 'rusty-sword', price: 20 },
            { itemID: 'finer', base: 'rusty-sword', price: 20 },
          ],
          nextID: null,
        },
      },
      {
        kind: 'answered',
        answer: {
          kind: 'needs-yes',
          ask: {
            key: 'sword',
            moves: [
              {
                kind: 'burn',
                from: { kind: 'avatar', avatarID: 'sage' },
                goods: { items: ['sword'], counts: [] },
              },
              {
                kind: 'give',
                from: { kind: 'faucet', reason: 'bought sword' },
                to: { kind: 'avatar', avatarID: 'sage' },
                goods: { items: [], counts: [{ name: 'gold', amount: 20 }] },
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
      { kind: 'answered', answer: { offers: [], nextID: null } },
      { kind: 'answered', answer: { offers: [], nextID: null } },
      {
        kind: 'answered',
        answer: {
          kind: 'done',
          moved: [
            {
              kind: 'count',
              count: { name: 'gold', amount: 20 },
              from: null,
              to: { kind: 'avatar', avatarID: 'sage' },
            },
          ],
        },
      },
    ],
  });

  const sell = await ctx.page.findByRole('button', { name: 'Sell Common Rusty sword' });

  await userEvent.click(sell);

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  await userEvent.click(agree);
  await ctx.page.findByRole('button', { name: 'Check sale of Common Rusty sword' });

  // what happens to another item leaves the first sale to check
  await userEvent.click(ctx.page.getByRole('button', { name: 'Sell rare Rusty sword' }));
  await ctx.page.findByText(/^You are wearing rare Rusty sword/u);

  act(() => {
    setDeviceStatus({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    });
  });

  await ctx.page.findByText(/^The shop needs a connection/u);

  act(() => {
    setDeviceStatus({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    });
  });

  // it reads the offers as it opens again, and once more for the goods that changed
  await waitFor(() => {
    expect(ctx.listCalls().filter((call) => call.name === 'listOffers')).toHaveLength(3);
  });

  await ctx.page.findByText(/^Nothing to sell/u);
  await userEvent.click(ctx.page.getByRole('button', { name: 'Check sale of Common Rusty sword' }));

  const message = await ctx.page.findByText('Sold Common Rusty sword for 20 gold.');

  expect(message).toBeInTheDocument();
  expect(ctx.page.queryByRole('button', { name: /^Check sale/u })).not.toBeInTheDocument();
});

test.each([
  {
    state: 'worn',
    gear: { worn: { weapon: 'sword' } },
    mark: 'Worn',
    text: 'You are wearing Common Rusty sword. Take it off on the Avatar page to sell it.',
  },
  {
    state: 'ready',
    gear: { ready: [{ itemID: 'sword', class: 'sword', lines: [] }] },
    mark: 'Ready offline',
    text: 'Common Rusty sword is kept ready offline. Release it on the Avatar page to sell it.',
  },
])('it lists a $state item, and refuses it before it asks the player', async (row) => {
  const ctx = setupTest({
    avatar: buildMockAvatar({ gear: row.gear }),
    gear: [{ kind: 'free', item: buildMockItem() }],
    answers: [
      {
        kind: 'answered',
        answer: {
          offers: [{ itemID: 'sword', base: 'rusty-sword', price: 20 }],
          nextID: null,
        },
      },
    ],
  });

  await ctx.page.findByText(row.mark);
  await userEvent.click(ctx.page.getByRole('button', { name: 'Sell Common Rusty sword' }));
  await ctx.page.findByText(row.text);

  expect(ctx.listCalls()).toStrictEqual([{ name: 'listOffers', input: { afterID: null } }]);
});

test('it says so when there is nothing to sell', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [],
    answers: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
  });

  const message = await ctx.page.findByText(/^Nothing to sell/u);

  expect(message).toBeInTheDocument();
});

test('it says so when the shop gives no answer', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [],
    answers: [{ kind: 'unknown' }],
  });

  const message = await ctx.page.findByText(/^The shop could not be reached/u);

  expect(message).toBeInTheDocument();
});

test('it says that it needs a connection while the device is offline', async () => {
  const ctx = setupTest({
    avatar: buildMockAvatar(),
    gear: [],
    answers: [{ kind: 'answered', answer: { offers: [], nextID: null } }],
  });

  await ctx.page.findByText(/^Nothing to sell/u);

  act(() => {
    setDeviceStatus({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    });
  });

  await waitFor(() => {
    expect(ctx.page.getByText(/^The shop needs a connection/u)).toBeInTheDocument();
  });
});
