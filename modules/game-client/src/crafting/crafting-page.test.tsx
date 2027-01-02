import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, ShownAvatar } from '@vers/device-contract';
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
import { CraftingPage } from './crafting-page';
import { buildMockOffers } from './test-utils/build-mock-offers';

type Call = DeviceInputs['server']['callFeature'];

interface CraftingOptions {
  readonly avatar?: ShownAvatar;
  readonly gold?: number;

  // what the features service answers to each call, in turn
  readonly answers: ReadonlyArray<Extract<FeatureAnswer, { kind: 'answered' }>['answer'] | null>;
}

function setupTest(options: CraftingOptions) {
  const answers = [...options.answers];

  // a test changes what the avatar owns
  const gear: Array<OwnedRow> = [{ kind: 'free', item: buildMockItem() }];

  const callFeature = mock((_call: Call) => {
    const answer = answers.shift() ?? null;

    const value: FeatureAnswer =
      answer === null ? { kind: 'unknown' } : { kind: 'answered', answer };

    return Promise.resolve({ kind: 'answered' as const, value });
  });

  let changeNumber = 0;

  const stub = createStubDevice(options.avatar ?? buildMockAvatar(), {
    server: {
      callFeature,
      signYes: () =>
        Promise.resolve({
          kind: 'answered',
          value: { by: 'sage', untilMs: 1, signature: 'signed' },
        }),

      // what the game itself says of the craft, beside what the crafting page shows
      readNames: (call) =>
        Promise.resolve({
          kind: 'answered',
          value: {
            items: [],
            avatars: [],
            crafts: call.input.crafts.map((craft) => ({
              ...craft,
              adds: [
                {
                  affix: 'jagged',
                  title: 'Jagged',
                  stat: 'bleeding/chance',
                  least: 200_000,
                  most: 400_000,
                  chance: 1_000_000,
                },
              ],
            })),
          },
        }),

      // each read finds that the goods changed
      readGoods: () => {
        changeNumber += 1;

        return Promise.resolve({
          kind: 'answered',
          value: {
            account: {
              economy: 'trade',
              counts: [{ name: 'gold', amount: options.gold ?? 80, grantID: 'grant' }],
              changeNumber,
            },
            gear: [...gear],
          },
        });
      },
    },
  });

  setActiveAvatar('sage');

  // the waits between two tries of a lost craft pass at once
  const clock = { ...systemClock, sleep: () => Promise.resolve() };

  const page = render(
    <GamePartsContext value={buildStubParts({ device: stub.device, clock })}>
      <QueryClientProvider client={new QueryClient()}>
        <FeatureHost feature={{ name: 'crafting', title: 'Crafting' }}>
          <CraftingPage />
        </FeatureHost>
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const press = async (name: string) => {
    const button = await page.findByRole('button', { name });

    await userEvent.click(button);
  };

  return {
    page,
    gear,
    press,
    listCalls: () => callFeature.mock.calls.map((call) => call[0].input.name),
  };
}

test('it shows what the recipe costs, and what it can add to the item', async () => {
  const ctx = setupTest({ answers: [buildMockOffers()] });

  const entry = await ctx.page.findByRole('listitem');

  expect(entry.textContent).toBe(
    'Common Rusty sword+2 damageSharpen adds one line:100%: Keen, +2 to +4 damageSharpen for 50 gold',
  );
});

test('it changes the item once the player agrees, and shows what it made', async () => {
  const sage = { kind: 'avatar', avatarID: 'sage' };
  const paid = { name: 'gold', amount: 50 };

  const ctx = setupTest({
    answers: [
      buildMockOffers(),
      {
        kind: 'needs-yes',
        ask: {
          key: 'sword',
          moves: [
            { kind: 'burn', from: sage, goods: { items: [], counts: [paid] } },
            {
              kind: 'craft',
              by: 'sage',
              itemID: 'sword',
              craft: 'crafting/sharpen',
              revision: 'seen',
            },
          ],
        },
      },
      {
        kind: 'done',
        moved: [
          { kind: 'count', count: paid, from: sage, to: null },
          { kind: 'item', itemID: 'sword', from: sage, to: null },
          { kind: 'item', itemID: 'made', from: null, to: sage },
        ],
      },
      buildMockOffers({ offers: [] }),
    ],
  });

  await ctx.press('Sharpen Common Rusty sword');

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  // the question takes its words from the game, and none from this page
  await ctx.page.findByText(/^100%: Jagged, /u);

  ctx.gear[0] = {
    kind: 'free',
    item: buildMockItem({
      id: 'made',
      affixes: [
        { affix: 'Keen', group: 'damage', roll: 1, line: { stat: 'fight/damage', amount: 3000 } },
      ],
    }),
  };

  await userEvent.click(agree);
  await ctx.page.findByText('You changed Common Rusty sword, for 50 gold.');

  const made = await ctx.page.findByText('Just made');

  expect(made).toBeInTheDocument();
  expect(ctx.page.getByText('Keen: +3 damage')).toBeInTheDocument();
  expect(ctx.listCalls()).toStrictEqual(['listOffers', 'craft', 'craft', 'listOffers']);
});

test.each([
  { title: 'that changed', craft: 'crafting/sharpen', revision: 'new' },
  { title: 'that another tab asked for', craft: 'crafting/temper', revision: 'seen' },
])('it asks nothing for a recipe $title, and reads the recipes again', async (row) => {
  const dearer = [{ name: 'gold', amount: 60 }];

  const ctx = setupTest({
    answers: [
      buildMockOffers(),
      {
        kind: 'needs-yes',
        ask: {
          key: 'sword',
          moves: [
            {
              kind: 'burn',
              from: { kind: 'avatar', avatarID: 'sage' },
              goods: { items: [], counts: dearer },
            },
            {
              kind: 'craft',
              by: 'sage',
              itemID: 'sword',
              craft: row.craft,
              revision: row.revision,
            },
          ],
        },
      },
      buildMockOffers({
        revision: 'new',
        recipes: [{ craft: 'crafting/sharpen', title: 'Sharpen', price: dearer }],
      }),
    ],
  });

  await ctx.press('Sharpen Common Rusty sword');
  await ctx.page.findByText(/^The recipe has changed/u);

  const repriced = await ctx.page.findByText('Sharpen for 60 gold');

  expect(repriced).toBeInTheDocument();
  expect(ctx.page.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each([
  {
    title: 'a worn item',
    gold: 80,
    gear: { worn: { weapon: 'sword' } },
    text: 'You are wearing Common Rusty sword. Take it off on the Avatar page to change it.',
  },
  {
    title: 'an item that is ready offline',
    gold: 80,
    gear: { ready: [{ itemID: 'sword', class: 'sword', lines: [] }] },
    text: 'Common Rusty sword is kept ready offline. Release it on the Avatar page to change it.',
  },
  {
    title: 'a price that the player cannot pay',
    gold: 49,
    gear: {},
    text: 'You have too little gold.',
  },
])('it lets no player press the button for $title, and says why', async (row) => {
  const ctx = setupTest({
    avatar: buildMockAvatar({ gear: row.gear }),
    gold: row.gold,
    answers: [buildMockOffers()],
  });

  const button = await ctx.page.findByRole('button', { name: 'Sharpen Common Rusty sword' });

  expect(button).toBeDisabled();
  expect(ctx.page.getByText(row.text)).toBeInTheDocument();
});

test.each([
  {
    title: 'has no room',
    hasRoom: false,
    text: 'Common Rusty sword has no room for another line.',
  },
  {
    title: 'has all that the recipe adds',
    hasRoom: true,
    text: 'Common Rusty sword already has every kind of line that Sharpen adds.',
  },
])('it keeps an item in the list that $title, and says why it takes no craft', async (row) => {
  const offers = [{ itemID: 'sword', craft: 'crafting/sharpen', hasRoom: row.hasRoom, adds: [] }];
  const ctx = setupTest({ answers: [buildMockOffers({ offers })] });

  const entry = await ctx.page.findByRole('listitem');

  expect(entry.textContent).toBe(`Common Rusty sword+2 damage${row.text}Sharpen for 50 gold`);
  expect(ctx.page.getByRole('button', { name: 'Sharpen Common Rusty sword' })).toBeDisabled();
});

test('it keeps an item in the list that is up for sale, and says how to change it', async () => {
  const ctx = setupTest({ answers: [buildMockOffers()] });

  ctx.gear.splice(0, 1, {
    kind: 'held',
    item: buildMockItem(),
    holdID: 'listing',
    feature: 'trading',
  });

  const button = await ctx.page.findByRole('button', { name: 'Sharpen Common Rusty sword' });

  expect(button).toBeDisabled();

  expect(
    ctx.page.getByText(
      'Common Rusty sword is set aside, such as for a sale. Take it back to change it.',
    ),
  ).toBeInTheDocument();
});

test('it shows a price that went down to a player who comes back to the page', async () => {
  const repricedOffers = buildMockOffers({
    revision: 'new',
    recipes: [
      { craft: 'crafting/sharpen', title: 'Sharpen', price: [{ name: 'gold', amount: 40 }] },
    ],
  });

  // the page asks once for its return, and once for the goods that it reads then
  const ctx = setupTest({
    gold: 40,
    answers: [buildMockOffers(), repricedOffers, repricedOffers],
  });

  await ctx.page.findByText('You have too little gold.');

  act(() => {
    globalThis.dispatchEvent(new Event('visibilitychange'));
  });

  const repriced = await ctx.page.findByText('Sharpen for 40 gold');

  expect(repriced).toBeInTheDocument();
  expect(ctx.page.getByRole('button', { name: 'Sharpen Common Rusty sword' })).toBeEnabled();
});

test('it keeps a way to check a craft with no answer', async () => {
  const ctx = setupTest({
    answers: [
      buildMockOffers(),
      {
        kind: 'needs-yes',
        ask: {
          key: 'sword',
          moves: [
            {
              kind: 'burn',
              from: { kind: 'avatar', avatarID: 'sage' },
              goods: { items: [], counts: [{ name: 'gold', amount: 50 }] },
            },
            {
              kind: 'craft',
              by: 'sage',
              itemID: 'sword',
              craft: 'crafting/sharpen',
              revision: 'seen',
            },
          ],
        },
      },

      // the first try and its three retries
      null,
      null,
      null,
      null,
      {
        kind: 'done',
        moved: [
          {
            kind: 'count',
            count: { name: 'gold', amount: 50 },
            from: { kind: 'avatar', avatarID: 'sage' },
            to: null,
          },
        ],
      },
      buildMockOffers({ offers: [] }),
    ],
  });

  await ctx.press('Sharpen Common Rusty sword');
  await ctx.press('Agree');
  await ctx.press('Check Common Rusty sword');

  const message = await ctx.page.findByText('You changed Common Rusty sword, for 50 gold.');

  expect(message).toBeInTheDocument();
  expect(ctx.page.queryByRole('button', { name: /^Check/u })).not.toBeInTheDocument();
});

test('it names what was paid when another tab crafted the item first', async () => {
  const ctx = setupTest({
    answers: [
      buildMockOffers(),
      {
        kind: 'done',
        moved: [
          {
            kind: 'count',
            count: { name: 'gold', amount: 60 },
            from: { kind: 'avatar', avatarID: 'sage' },
            to: null,
          },
        ],
      },
      buildMockOffers({ offers: [] }),
    ],
  });

  await ctx.press('Sharpen Common Rusty sword');

  const message = await ctx.page.findByText('You changed Common Rusty sword, for 60 gold.');

  expect(message).toBeInTheDocument();
});

test('it says so when no recipe fits what the player owns', async () => {
  const ctx = setupTest({ answers: [buildMockOffers({ offers: [] })] });

  const message = await ctx.page.findByText(/^Nothing to craft on/u);

  expect(message).toBeInTheDocument();
});

test('it says so when the game gives no answer', async () => {
  const ctx = setupTest({ answers: [null] });

  const message = await ctx.page.findByText(/^The recipes could not be reached/u);

  expect(message).toBeInTheDocument();
});

test('it says that it needs a connection while the device is offline', async () => {
  const ctx = setupTest({ answers: [buildMockOffers({ offers: [] })] });

  await ctx.page.findByText(/^Nothing to craft on/u);

  act(() => {
    setDeviceStatus({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    });
  });

  const message = await ctx.page.findByText(/^Crafting needs a connection/u);

  expect(message).toBeInTheDocument();
});
