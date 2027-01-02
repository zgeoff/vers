import { expect, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildStubPlay } from '../../test-utils/build-stub-play';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it names no server to a player who plays completely offline', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/codex',
    play: buildStubPlay({ kind: 'offline' }),
  });

  const line = await game.findByText(/Offline saves: kept/u);

  expect(line.textContent).toBe('This device: saved · Offline saves: kept');
});

test.each([
  { answer: 'kept', text: 'Offline saves: kept' },
  { answer: 'best-effort', text: 'Offline saves: best effort' },
  { answer: 'not-offered', text: 'Offline saves: not offered by this browser' },
] as const)('it says "$text" when the browser answers $answer', async (row) => {
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/codex',
    readStorage: () => Promise.resolve(row.answer),
  });

  const line = await game.findByText(new RegExp(row.text, 'u'));

  expect(line).toHaveTextContent(
    `This device: saved · server has every finished fight · ${row.text}`,
  );
});

test('it says that the browser has not answered while its question is open', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/codex',
    readStorage: () => new Promise(() => {}),
  });

  const line = await game.findByText(/^This device: saved/u);

  expect(line).toHaveTextContent('Offline saves: not answered yet');
});

test('it says nothing of a save once the device could not save', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/codex' });

  await game.findByText(/^This device: saved/u);

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'stopped', reason: 'cannot-save' },
    },
  });

  await waitFor(() => {
    expect(game.queryByText(/^This device: saved/u)).toBeNull();
  });

  expect(game.getByText(/^This device could not save, so play has stopped/u)).toBeInTheDocument();
});
