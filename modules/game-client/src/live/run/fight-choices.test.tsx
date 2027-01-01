import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink } from '@vers/device-contract';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it offers each kind of fight by its title, and starts the one that the player picks', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Hold out' });

  expect(game.getByRole('link', { name: 'Clear the waves' })).toBeVisible();

  await userEvent.click(start);

  await waitFor(() => {
    expect(startStage.mock.calls.map(([call]) => call.run)).toStrictEqual([
      { kind: 'start', activityID: 'map-holdout', nodeID: '0_0' },
    ]);
  });
});

test('it says that the fights are on their way, and shows them once the content is saved', async () => {
  const full = createStubDevice(buildMockAvatar()).device.readContent;
  const readContent = mock<DeviceLink['readContent']>(() => Promise.resolve(null));
  const stub = createStubDevice(buildMockAvatar(), { readContent });
  const game = openGame({ device: stub.device, path: '/explore' });

  const wait = await game.findByText('The fights for this avatar are on their way.');

  readContent.mockImplementation(full);
  stub.send({ kind: 'changed' });

  await game.findByRole('link', { name: 'Hold out' });

  expect(wait).not.toBeInTheDocument();
});

test('it asks for a connection when the content is missing offline', async () => {
  const stub = createStubDevice(buildMockAvatar(), { readContent: () => Promise.resolve(null) });
  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByText('The fights for this avatar are on their way.');

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });

  const wait = await game.findByText('Connect to the network to get the fights for this avatar.');

  expect(wait).toBeVisible();
});
