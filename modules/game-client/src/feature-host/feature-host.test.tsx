import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink } from '@vers/device-contract';
import type { Move } from '@vers/ledger-contract';
import { z } from 'zod';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildMockItem } from '../test-utils/build-mock-item';
import { buildStubParts } from '../test-utils/build-stub-parts';
import { createStubDevice } from '../test-utils/create-stub-device';
import { ForgePage } from '../test-utils/forge-page';
import { FeatureHost } from './feature-host';

// a page with one button, which melts a sword for gold
function setupTest(server: Partial<DeviceLink['server']>) {
  const moves: ReadonlyArray<Move> = [
    {
      kind: 'burn',
      from: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: ['sword'], counts: [] },
    },
    {
      kind: 'give',
      from: { kind: 'faucet', reason: 'melted' },
      to: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: [], counts: [{ name: 'gold', amount: 5 }] },
    },
  ];

  const callFeature = mock((call: DeviceInputs['server']['callFeature']) => {
    const sent = z.object({ yes: z.unknown() }).parse(call.input.input);

    return Promise.resolve({
      kind: 'answered' as const,
      value: {
        kind: 'answered' as const,
        answer:
          sent.yes === null
            ? { kind: 'needs-yes', ask: { key: 'sword', moves: structuredClone([...moves]) } }
            : { kind: 'done' },
      },
    });
  });

  const askForNews = mock(() => Promise.resolve());

  const stub = createStubDevice(buildMockAvatar(), {
    askForNews,
    server: {
      callFeature,
      readGoods: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            account: { economy: 'trade', counts: [], changeNumber: 1 },
            gear: [{ kind: 'free', item: buildMockItem() }],
          },
        }),
      ...server,
    },
  });

  setActiveAvatar('sage');

  const page = render(
    <GamePartsContext value={buildStubParts({ device: stub.device })}>
      <QueryClientProvider client={new QueryClient()}>
        <FeatureHost feature={{ name: 'forge', title: 'Forge' }}>
          <ForgePage />
        </FeatureHost>
      </QueryClientProvider>
    </GamePartsContext>,
  );

  return { page, moves, callFeature, askForNews };
}

test('it says what leaves the avatar and what comes, and signs just that once the player agrees', async () => {
  const yes = { by: 'sage', untilMs: 1, signature: 'signed' };

  const signYes = mock((_call: DeviceInputs['server']['signYes']) =>
    Promise.resolve({ kind: 'answered' as const, value: yes }),
  );

  const ctx = setupTest({ signYes });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const dialog = await ctx.page.findByRole('dialog', { name: 'Forge: do you agree?' });

  const leaves = within(dialog).getByRole('region', { name: 'Leaves Sage' });
  const comes = within(dialog).getByRole('region', { name: 'Sage gets' });

  expect(leaves).toHaveTextContent('Common Rusty sword+2 damage');
  expect(comes).toHaveTextContent('5 gold');
  expect(signYes).not.toHaveBeenCalled();

  await userEvent.click(within(dialog).getByRole('button', { name: 'Agree' }));
  await ctx.page.findByText('done');

  expect(signYes.mock.calls).toStrictEqual([
    [{ accountID: 'ada', input: { by: 'sage', feature: 'forge', key: 'sword', moves: ctx.moves } }],
  ]);

  expect(ctx.callFeature).toHaveBeenLastCalledWith({
    accountID: 'ada',
    input: { avatarID: 'sage', feature: 'forge', name: 'melt', input: { yes } },
  });

  expect(ctx.askForNews).toHaveBeenCalledTimes(1);
});

test('it takes no yes before the game has listed what the avatar owns', async () => {
  const ctx = setupTest({ readGoods: () => new Promise(() => {}) });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  expect(agree).toBeDisabled();
});

test('it names the item of another player and its seller before it takes a yes', async () => {
  const names = Promise.withResolvers<Awaited<ReturnType<DeviceLink['server']['readNames']>>>();
  const readNames = mock((_call: DeviceInputs['server']['readNames']) => names.promise);

  const ctx = setupTest({
    readNames,
    callFeature: () =>
      Promise.resolve({
        kind: 'answered',
        value: {
          kind: 'answered',
          answer: {
            kind: 'needs-yes',
            ask: {
              key: 'axe',
              moves: [
                {
                  kind: 'sell',
                  holdID: 'a',
                  itemID: 'axe',
                  to: 'sage',
                  price: { name: 'gold', amount: 5 },
                },
              ],
            },
          },
        },
      }),
  });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  await waitFor(() => {
    expect(readNames.mock.calls).toStrictEqual([
      [{ accountID: 'ada', input: { itemIDs: ['axe'], avatarIDs: [], crafts: [] } }],
    ]);
  });

  expect(agree).toBeDisabled();

  names.resolve({
    kind: 'answered',
    value: {
      items: [{ item: buildMockItem({ id: 'axe' }), ownerName: 'Rowan' }],
      avatars: [],
      crafts: [],
    },
  });

  await ctx.page.findByText('Rowan sells Common Rusty sword.');

  expect(agree).toBeEnabled();
});

test('it takes no yes on the names of an earlier question, because an item changes owners', async () => {
  const readNames = mock(
    (_call: DeviceInputs['server']['readNames']): ReturnType<DeviceLink['server']['readNames']> =>
      Promise.reject(new Error('The link is gone')),
  );

  readNames.mockResolvedValueOnce({
    kind: 'answered',
    value: {
      items: [{ item: buildMockItem(), ownerName: 'Rowan' }],
      avatars: [],
      crafts: [],
    },
  });

  const ctx = setupTest({
    readNames,
    readGoods: () =>
      Promise.resolve({
        kind: 'answered',
        value: { account: { economy: 'trade', counts: [], changeNumber: 1 }, gear: [] },
      }),
  });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);
  await ctx.page.findByRole('region', { name: 'Leaves Sage' });
  await userEvent.click(ctx.page.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(melt);
  await ctx.page.findByText(/^The game can't say yet what you would agree to/u);

  expect(ctx.page.getByRole('button', { name: 'Agree' })).toBeDisabled();
});

test.each<{
  title: string;
  answer: Awaited<ReturnType<DeviceLink['server']['readNames']>>;
}>([
  { title: 'the game gives no names', answer: { kind: 'no-answer' } },
  {
    title: 'the game leaves out a name',
    answer: { kind: 'answered', value: { items: [], avatars: [], crafts: [] } },
  },
])('it says so, and takes no yes, while $title', async (row) => {
  const ctx = setupTest({
    readNames: () => Promise.resolve(row.answer),
    readGoods: () =>
      Promise.resolve({
        kind: 'answered',
        value: { account: { economy: 'trade', counts: [], changeNumber: 1 }, gear: [] },
      }),
  });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const alert = await ctx.page.findByRole('alert');

  expect(alert).toHaveTextContent(/^The game can't say yet what you would agree to/u);
  expect(ctx.page.getByRole('button', { name: 'Agree' })).toBeDisabled();
});

test('it never agrees by a key that the player held down on the page', async () => {
  const signYes = mock(() => Promise.resolve({ kind: 'no-answer' as const }));
  const ctx = setupTest({ signYes });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const leaves = await ctx.page.findByRole('region', { name: 'Leaves Sage' });

  await waitFor(() => {
    expect(leaves.parentElement).toHaveFocus();
  });

  await userEvent.keyboard('{Enter}');

  expect(signYes).not.toHaveBeenCalled();
});

test('it signs nothing when the player cancels', async () => {
  const signYes = mock(() => Promise.resolve({ kind: 'no-answer' as const }));
  const ctx = setupTest({ signYes });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const cancel = await ctx.page.findByRole('button', { name: 'Cancel' });

  await userEvent.click(cancel);
  await ctx.page.findByText('cancelled');

  expect(ctx.page.queryByRole('dialog')).not.toBeInTheDocument();
  expect(signYes).not.toHaveBeenCalled();
  expect(ctx.callFeature).toHaveBeenCalledTimes(1);
});

test.each([
  { kind: 'no-answer', text: /^This needs a connection/u },
  { kind: 'session-expired', text: /^Sign in again/u },
  { kind: 'app-outdated', text: /^This game is too old/u },
  { kind: 'not-found', text: /^This avatar was deleted/u },
] as const)('it keeps the question open and says why when a signature gets $kind', async (row) => {
  const ctx = setupTest({ signYes: () => Promise.resolve({ kind: row.kind }) });

  const melt = await ctx.page.findByRole('button', { name: 'Melt' });

  await userEvent.click(melt);

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  await userEvent.click(agree);

  const alert = await ctx.page.findByRole('alert');

  expect(alert).toHaveTextContent(row.text);
  expect(ctx.page.getByRole('button', { name: 'Agree' })).toBeEnabled();
  expect(ctx.callFeature).toHaveBeenCalledTimes(1);
});
