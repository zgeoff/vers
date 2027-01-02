import { expect, test } from 'bun:test';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it says why the map is empty for an avatar that this device never opened', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    readAvatar: () => Promise.resolve(null),
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'needs-connection' }),
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  const line = await game.findByText('Connect to the network to resume play on this device.');

  expect(line).toBeInTheDocument();
});

test('it shows the map alone once the avatar is open', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByText('Clear the waves');

  expect(game.queryByRole('alert')).toBeNull();
});
