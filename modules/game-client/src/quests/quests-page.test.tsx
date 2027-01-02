import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs } from '@vers/device-contract';
import type { FeatureAnswer } from '@vers/feature-contract';
import { systemClock } from '@zgeoff/std';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { setDeviceStatus } from '../device/state/set-device-status';
import { FeatureHost } from '../feature-host/feature-host';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildStubParts } from '../test-utils/build-stub-parts';
import { createStubDevice } from '../test-utils/create-stub-device';
import { QuestsPage } from './quests-page';
import { buildMockQuest } from './test-utils/build-mock-quest';
import type { ShownQuest } from './types';

type Call = DeviceInputs['server']['callFeature'];

// answers what the features service would, by the name of the call
function setupTest(answer: (name: string, input: unknown) => FeatureAnswer) {
  const callFeature = mock((call: Call) =>
    Promise.resolve({
      kind: 'answered' as const,
      value: answer(call.input.name, call.input.input),
    }),
  );

  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      callFeature,
      signYes: () =>
        Promise.resolve({
          kind: 'answered',
          value: { by: 'sage', untilMs: 1, signature: 'signed' },
        }),
      readGoods: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            account: {
              economy: 'trade',
              counts: [
                { name: 'gold', amount: 1200, grantID: 'grant' },
                { name: 'wolf-claw', amount: 6, grantID: 'grant' },
              ],
              changeNumber: 1,
            },
            gear: [],
          },
        }),
    },
  });

  setActiveAvatar('sage');

  const clock = { ...systemClock, sleep: () => Promise.resolve() };

  const page = render(
    <GamePartsContext value={buildStubParts({ device: stub.device, clock })}>
      <QueryClientProvider client={new QueryClient()}>
        <FeatureHost feature={{ name: 'quests', title: 'Quests' }}>
          <QuestsPage />
        </FeatureHost>
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const listCalls = () =>
    callFeature.mock.calls
      .map((call) => ({ name: call[0].input.name, input: call[0].input.input }))
      .filter((call) => call.name !== 'listQuests');

  return { page, listCalls };
}

test('it lists each quest with its reward, its progress and what the player can do', async () => {
  const claws = buildMockQuest({
    questID: 'five-claws',
    title: 'Hand in 5 wolf claws',
    state: 'taken',
    task: { kind: 'hand-in', amount: 5, name: 'wolf-claw', mark: null },
  });

  const paid = buildMockQuest({ questID: 'old', state: 'paid' });

  const ctx = setupTest(() => ({
    kind: 'answered',
    answer: { quests: [buildMockQuest(), claws, paid] },
  }));

  await ctx.page.findByText('wolf claw: 5 of 5');

  const texts = ctx.page.getAllByRole('listitem').map((entry) => entry.textContent);

  expect(texts).toStrictEqual([
    'Kill 5 wolves25 goldTake',
    'Hand in 5 wolf clawswolf claw: 5 of 525 goldHand in',
    'Kill 5 wolvesDone25 gold',
  ]);
});

test('it takes a quest, and shows it as taken', async () => {
  let state: ShownQuest['state'] = 'open';

  const ctx = setupTest((name) => {
    if (name === 'take') {
      state = 'taken';

      return { kind: 'answered', answer: { kind: 'taken' } };
    }

    return { kind: 'answered', answer: { quests: [buildMockQuest({ state })] } };
  });

  const take = await ctx.page.findByRole('button', { name: 'Take: Kill 5 wolves' });

  await userEvent.click(take);
  await ctx.page.findByText('You took “Kill 5 wolves”.');
  await ctx.page.findByText('0 of 5 killed since you took it');

  expect(ctx.page.getByRole('button', { name: 'Claim: Kill 5 wolves' })).toBeInTheDocument();
  expect(ctx.listCalls()).toStrictEqual([{ name: 'take', input: { questID: 'five-wolves' } }]);
});

test.each([
  { task: { kind: 'kills', amount: 5, kills: 4 }, name: 'Claim: Kill 5 wolves', isReady: false },
  { task: { kind: 'kills', amount: 5, kills: 5 }, name: 'Claim: Kill 5 wolves', isReady: true },
  {
    task: { kind: 'hand-in', amount: 7, name: 'wolf-claw', mark: null },
    name: 'Hand in: Kill 5 wolves',
    isReady: false,
  },
  {
    task: { kind: 'hand-in', amount: 6, name: 'wolf-claw', mark: null },
    name: 'Hand in: Kill 5 wolves',
    isReady: true,
  },
] as const)('it lets the player finish $task with 6 claws: $isReady', async (row) => {
  const ctx = setupTest(() => ({
    kind: 'answered',
    answer: { quests: [buildMockQuest({ state: 'taken', task: row.task })] },
  }));

  await ctx.page.findByText('1,200');

  const button = await ctx.page.findByRole('button', { name: row.name });

  expect(button.hasAttribute('disabled')).toBe(!row.isReady);
});

test('it hands in claws only once the player agrees', async () => {
  const claws = buildMockQuest({
    questID: 'five-claws',
    title: 'Hand in 5 wolf claws',
    state: 'taken',
    task: { kind: 'hand-in', amount: 5, name: 'wolf-claw', mark: null },
  });

  const ask = {
    key: 'five-claws',
    moves: [
      {
        kind: 'burn',
        from: { kind: 'avatar', avatarID: 'sage' },
        goods: { items: [], counts: [{ name: 'wolf-claw', amount: 5 }] },
      },
      {
        kind: 'give',
        from: { kind: 'faucet', reason: 'paid five-claws' },
        to: { kind: 'avatar', avatarID: 'sage' },
        goods: { items: [], counts: [{ name: 'gold', amount: 25 }] },
      },
    ],
  };

  const ctx = setupTest((name, input) => {
    if (name === 'listQuests') {
      return { kind: 'answered', answer: { quests: [claws] } };
    }

    return {
      kind: 'answered',
      answer: Bun.deepEquals(input, { questID: 'five-claws', yes: null })
        ? { kind: 'needs-yes', ask }
        : { kind: 'done', moved: [] },
    };
  });

  const button = await ctx.page.findByRole('button', { name: 'Hand in: Hand in 5 wolf claws' });

  await userEvent.click(button);

  const cancel = await ctx.page.findByRole('button', { name: 'Cancel' });

  await userEvent.click(cancel);
  await ctx.page.findByText('You handed in nothing.');
  await userEvent.click(button);

  const agree = await ctx.page.findByRole('button', { name: 'Agree' });

  await userEvent.click(agree);
  await ctx.page.findByText('You finished “Hand in 5 wolf claws” and got 25 gold.');

  const unsigned = { name: 'handIn', input: { questID: 'five-claws', yes: null } };
  const yes = { by: 'sage', untilMs: 1, signature: 'signed' };

  expect(ctx.listCalls()).toStrictEqual([
    unsigned,
    unsigned,
    { name: 'handIn', input: { questID: 'five-claws', yes } },
  ]);
});

test('it says so when the quests give no answer', async () => {
  const ctx = setupTest(() => ({ kind: 'unknown' }));

  const message = await ctx.page.findByText(/^The quests could not be reached/u);

  expect(message).toBeInTheDocument();
});

test('it says that fights still count while there is no connection', async () => {
  const ctx = setupTest(() => ({ kind: 'answered', answer: { quests: [buildMockQuest()] } }));

  await ctx.page.findByText('Kill 5 wolves');

  act(() => {
    setDeviceStatus({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    });
  });

  const message = await ctx.page.findByText(/^The quests need a connection.*still count/u);

  expect(message).toBeInTheDocument();
  expect(ctx.page.queryByRole('button', { name: /^Take/u })).not.toBeInTheDocument();
});
