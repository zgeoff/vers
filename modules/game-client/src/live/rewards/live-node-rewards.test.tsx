import { expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { DeviceLink, DeviceOutputs } from '@vers/device-contract';
import { systemClock } from '@zgeoff/std';
import { GamePartsContext } from '../../device/game-parts-context';
import { setWatchedFrame } from '../../device/state/set-watched-frame';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { LiveNodeRewards } from './live-node-rewards';

function setupTest() {
  const client = new QueryClient();

  const openPanel = (device: DeviceLink, avatar: Parameters<typeof createStubDevice>[0]) =>
    render(
      <GamePartsContext
        value={{
          device,
          address: {
            read: () => '/',
            buildHref: (path) => path,
            open: () => {},
            replace: () => {},
            subscribe: () => () => {},
          },
          clock: systemClock,
          choice: { read: () => null, write: () => {} },
          openSignIn: () => Promise.resolve(true),
          openAccount: () => Promise.resolve(true),
          takeSignOut: () => null,
          endSession: () => Promise.resolve(true),
          copy: {
            read: () => ({ isSaved: true, hasUpdate: false }),
            subscribe: () => () => {},
            update: () => {},
          },
          recordFault: () => {},
          recordEvent: () => {},
        }}
      >
        <QueryClientProvider client={client}>
          <LiveNodeRewards avatar={avatar} nodeID="0_0" />
        </QueryClientProvider>
      </GamePartsContext>,
    );

  return { openPanel };
}

test('it adds up what the run on this node gave, and leaves out a fight on another node', async () => {
  const ctx = setupTest();
  const avatar = buildMockAvatar();

  const answer: DeviceOutputs['server']['readRewards'] = {
    kind: 'answered',
    value: {
      kind: 'page',
      nextCursor: null,
      rewards: [
        { entryID: 'there', xp: 5, items: [], counts: [{ name: 'gold', amount: 7 }] },
        { entryID: 'here', xp: 5, items: [], counts: [{ name: 'gold', amount: 3 }] },
        { entryID: 'first', xp: 5, items: [], counts: [{ name: 'gold', amount: 2 }] },
      ],
    },
  };

  const stub = createStubDevice(avatar, {
    server: { readRewards: () => Promise.resolve(answer) },
  });

  setWatchedFrame(buildMockFrame({ end: 'won', closeID: 'first', stageID: '0_0:0:0' }));
  setWatchedFrame(buildMockFrame({ end: 'won', closeID: 'here', stageID: '0_0:1:0' }));
  setWatchedFrame(buildMockFrame({ end: 'won', closeID: 'there', stageID: '1_0:0:0' }));

  const rendered = ctx.openPanel(stub.device, avatar);

  const item = await rendered.findByRole('listitem');

  expect(item).toHaveTextContent('5 × gold');
});

test('it says that the rewards could not be loaded, and how many fights wait for theirs', async () => {
  const ctx = setupTest();

  const avatar = buildMockAvatar({
    summary: {
      closes: [
        buildMockClose({ entryID: 'one', state: 'unsent' }),
        buildMockClose({ entryID: 'two', state: 'stored' }),
      ],
    },
  });

  const stub = createStubDevice(avatar);
  const rendered = ctx.openPanel(stub.device, avatar);

  const failure = await rendered.findByText('Rewards could not be loaded.');

  expect(failure).toBeInTheDocument();
  expect(rendered.getByText('2 fights wait for their rewards.')).toBeInTheDocument();
});
