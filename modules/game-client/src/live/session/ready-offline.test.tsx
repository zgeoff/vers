import { expect, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it says that the game is ready offline once the game, the avatar and its rules are saved', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/settings' });

  const tab = await game.findByRole('tab', { name: 'Game' });

  await userEvent.click(tab);

  await expect(game.findByText('Ready offline.')).resolves.toBeInTheDocument();

  expect(game.getByText('Content 1')).toBeInTheDocument();
});

test('it says what is missing until then', async () => {
  const stub = createStubDevice(buildMockFightingAvatar(), {
    readContent: () => Promise.resolve(null),
  });

  const game = openGame({
    device: stub.device,
    path: '/settings',
    copy: { isSaved: false, hasUpdate: false },
  });

  const tab = await game.findByRole('tab', { name: 'Game' });

  await userEvent.click(tab);

  await expect(
    game.findByText('Not ready offline yet. Still to save: the game and the rules of its fights.'),
  ).resolves.toBeInTheDocument();
});
