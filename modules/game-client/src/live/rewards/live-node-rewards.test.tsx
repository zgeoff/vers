import { expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { GamePartsContext } from '../../device/game-parts-context';
import { setWatchedFrame } from '../../device/state/set-watched-frame';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { LiveNodeRewards } from './live-node-rewards';

test('it leaves out what a fight on another node gave', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      readRewards: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'page',
            nextCursor: null,
            rewards: [
              { entryID: 'there', xp: 5, items: [], counts: [{ name: 'gold', amount: 7 }] },
              { entryID: 'here', xp: 5, items: [], counts: [{ name: 'gold', amount: 3 }] },
            ],
          },
        }),
    },
  });

  setWatchedFrame(buildMockFrame({ end: 'won', closeID: 'here', stageID: '0_0:0:0' }));
  setWatchedFrame(buildMockFrame({ end: 'won', closeID: 'there', stageID: '1_0:0:0' }));

  const rendered = render(
    <GamePartsContext
      value={{
        device: stub.device,
        address: {
          read: () => '/',
          buildHref: (path) => path,
          open: () => {},
          replace: () => {},
          subscribe: () => () => {},
        },
        choice: { read: () => null, write: () => {} },
        openSignIn: () => {},
        openAccount: () => {},
        takeSignOut: () => false,
        endSession: () => Promise.resolve(true),
        copy: {
          read: () => ({ isSaved: true, hasUpdate: false }),
          subscribe: () => () => {},
          update: () => {},
        },
        recordFault: () => {},
      }}
    >
      <QueryClientProvider client={new QueryClient()}>
        <LiveNodeRewards avatar={buildMockAvatar()} nodeID="0_0" />
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const item = await rendered.findByText(/3/u);

  expect(item).toBeInTheDocument();
  expect(rendered.queryByText(/7/u)).not.toBeInTheDocument();
});
