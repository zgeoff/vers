import { expect, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it says that the account page needs a connection, and stays on the settings', async () => {
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/settings',
    openAccount: () => Promise.resolve(false),
  });

  const button = await game.findByRole('button', { name: 'Open your account' });

  await userEvent.click(button);

  const failure = await game.findByRole('alert');

  expect(failure).toHaveTextContent('This needs a connection. Try again once you are online.');
  expect(game.readPath()).toBe('/settings');
});
