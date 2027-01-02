import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

// a device with so many fights unsent, that signs out for whoever agrees to lose them
function setupTest() {
  let fights = 0;
  let accountID: string | null = 'ada';

  const signOut = mock((input: DeviceInputs['signOut']): Promise<DeviceOutputs['signOut']> => {
    if (fights > input.unsentFights) {
      return Promise.resolve({ kind: 'more-unsent', unsent: { fights, playedMs: 60_000 } });
    }

    accountID = null;

    stub.send({
      kind: 'status',
      status: {
        mustSignIn: false,
        mustUpdate: false,
        isOffline: false,
        playsUntilMs: null,
        doing: { kind: 'signed-out' },
      },
    });

    return Promise.resolve({ kind: 'signed-out' });
  });

  const readUnsent = mock(() => Promise.resolve({ accountID, fights, playedMs: fights * 60_000 }));
  const stub = createStubDevice(buildMockAvatar(), { signOut, readUnsent });

  const setFights = (count: number) => {
    fights = count;
  };

  // as the device does when a fight ends
  const endFight = () => {
    fights += 1;

    stub.send({ kind: 'changed' });
  };

  // as the device does when the server has taken fights
  const sendFights = (count: number) => {
    fights -= count;

    stub.send({ kind: 'changed' });
  };

  return { device: stub.device, signOut, readUnsent, setFights, endFight, sendFights };
}

test('it ends the session of the app after the device has left', async () => {
  const ctx = setupTest();
  const endSession = mock((_: string) => Promise.resolve(true));
  const game = openGame({ device: ctx.device, path: '/settings', endSession });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);

  await waitFor(() => {
    expect(endSession.mock.calls).toStrictEqual([['ada']]);
  });

  expect(ctx.signOut.mock.calls).toStrictEqual([[{ accountID: 'ada', unsentFights: 0 }]]);
  expect(game.queryByText('Sign in to play')).toBeNull();
});

test('it logs out with no press when the player asked outside the game', async () => {
  const ctx = setupTest();
  const endSession = mock((_: string) => Promise.resolve(true));
  const takeSignOut = mock((): string | null => null).mockImplementationOnce(() => 'ada');

  openGame({ device: ctx.device, path: '/settings', endSession, takeSignOut });

  await waitFor(() => {
    expect(endSession.mock.calls).toStrictEqual([['ada']]);
  });
});

test('it asks about unsent play first when the player asked outside the game', async () => {
  const ctx = setupTest();

  ctx.setFights(1);

  const takeSignOut = mock((): string | null => null).mockImplementationOnce(() => 'ada');
  const game = openGame({ device: ctx.device, path: '/settings', takeSignOut });

  await expect(game.findByText(/holding 1 fight/u)).resolves.toBeInTheDocument();

  expect(ctx.signOut).not.toHaveBeenCalled();
});

test('it logs nobody out when the player asked for an account that has gone since', async () => {
  const ctx = setupTest();
  const takeSignOut = mock((): string | null => null).mockImplementationOnce(() => 'grace');
  const game = openGame({ device: ctx.device, path: '/settings', takeSignOut });

  await expect(game.findByText(/nothing was logged out/u)).resolves.toBeInTheDocument();

  expect(ctx.signOut).not.toHaveBeenCalled();
});

test('it asks before it loses play, and asks again when more was saved since', async () => {
  const ctx = setupTest();

  ctx.setFights(1);

  const endSession = mock((_: string) => Promise.resolve(true));
  const game = openGame({ device: ctx.device, path: '/settings', endSession });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);
  await game.findByText(/holding 1 fight \(1 min of play\)/u);

  ctx.setFights(2);

  await userEvent.click(game.getByRole('button', { name: 'Log out anyway' }));
  await game.findByText(/holding 2 fights/u);
  await userEvent.click(game.getByRole('button', { name: 'Log out anyway' }));

  await waitFor(() => {
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  expect(ctx.signOut.mock.calls).toStrictEqual([
    [{ accountID: 'ada', unsentFights: 1 }],
    [{ accountID: 'ada', unsentFights: 2 }],
  ]);
});

test('it counts the fights that end while the player reads the question', async () => {
  const ctx = setupTest();

  ctx.setFights(1);

  const endSession = mock((_: string) => Promise.resolve(true));
  const game = openGame({ device: ctx.device, path: '/settings', endSession });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);
  await game.findByText(/holding 1 fight/u);

  ctx.endFight();

  await game.findByText(/holding 2 fights/u);
  await userEvent.click(game.getByRole('button', { name: 'Log out anyway' }));

  await waitFor(() => {
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  expect(ctx.signOut.mock.calls).toStrictEqual([[{ accountID: 'ada', unsentFights: 2 }]]);
});

test('it takes the fights that the server has by now off the question', async () => {
  const ctx = setupTest();

  ctx.setFights(5);

  const game = openGame({ device: ctx.device, path: '/settings' });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);
  await game.findByText(/holding 5 fights/u);

  ctx.sendFights(3);

  await expect(game.findByText(/holding 2 fights/u)).resolves.toBeInTheDocument();
});

test('it says that nothing is lost once the server has every fight', async () => {
  const ctx = setupTest();

  ctx.setFights(5);

  const endSession = mock((_: string) => Promise.resolve(true));
  const game = openGame({ device: ctx.device, path: '/settings', endSession });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);
  await game.findByText(/holding 5 fights/u);

  ctx.sendFights(5);

  await game.findByText(/you lose nothing/u);
  await userEvent.click(game.getByRole('button', { name: 'Log out now' }));

  await waitFor(() => {
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  expect(ctx.signOut.mock.calls).toStrictEqual([[{ accountID: 'ada', unsentFights: 0 }]]);
});

test('it agrees to lose nothing when a fight ends in the middle of a press', async () => {
  const ctx = setupTest();

  ctx.setFights(1);

  const user = userEvent.setup();
  const game = openGame({ device: ctx.device, path: '/settings' });

  const button = await game.findByRole('button', { name: 'Log out' });

  await user.click(button);
  await game.findByText(/holding 1 fight/u);

  ctx.sendFights(1);

  const safe = await game.findByRole('button', { name: 'Log out now' });

  await user.pointer({ keys: '[MouseLeft>]', target: safe });

  ctx.endFight();

  const unsafe = await game.findByRole('button', { name: 'Log out anyway' });

  await user.pointer({ keys: '[/MouseLeft]', target: unsafe });

  expect(ctx.signOut).not.toHaveBeenCalled();
});

test('it shows the newest count when the device answers with an older one', async () => {
  const ctx = setupTest();

  ctx.setFights(1);

  const game = openGame({ device: ctx.device, path: '/settings' });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);
  await game.findByText(/holding 1 fight/u);

  // the server takes both fights while the refusal is on its way
  ctx.signOut.mockImplementationOnce(async () => {
    ctx.readUnsent.mockClear();
    ctx.sendFights(1);

    await waitFor(() => {
      expect(ctx.readUnsent).toHaveBeenCalled();
    });

    return { kind: 'more-unsent', unsent: { fights: 2, playedMs: 120_000 } };
  });

  await userEvent.click(game.getByRole('button', { name: 'Log out anyway' }));

  await expect(game.findByText(/you lose nothing/u)).resolves.toBeInTheDocument();
});

test('it keeps the player signed in when they cancel', async () => {
  const ctx = setupTest();

  ctx.setFights(1);

  const game = openGame({ device: ctx.device, path: '/settings' });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);

  const cancel = await game.findByRole('button', { name: 'Cancel' });

  await userEvent.click(cancel);

  await waitFor(() => {
    expect(game.queryByRole('dialog', { name: /lose this progress/u })).toBeNull();
  });

  expect(ctx.signOut).not.toHaveBeenCalled();
});

// 75
test('it says that a sign-out with no connection did not finish, and stays signed in', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    signOut: () => Promise.resolve({ kind: 'no-answer' }),
  });

  const endSession = mock((_: string) => Promise.resolve(true));
  const game = openGame({ device: stub.device, path: '/settings', endSession });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);

  const alert = await game.findByRole('alert');

  expect(alert).toHaveTextContent('Log out didn’t finish. Check your connection and try again.');
  expect(endSession).not.toHaveBeenCalled();
});

test.each([
  { failure: 'did not answer', fail: () => Promise.resolve(false) },
  { failure: 'broke', fail: () => Promise.reject(new Error('no storage')) },
])('it offers the end of the session again when the site $failure', async (row) => {
  // the app still holds its session until the site has ended it
  const stub = createStubDevice(buildMockAvatar(), {
    signOut: () => Promise.resolve({ kind: 'signed-out' }),
  });

  const endSession = mock((_: string) => Promise.resolve(true)).mockImplementationOnce(row.fail);
  const game = openGame({ device: stub.device, path: '/settings', endSession });

  const button = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(button);

  const again = await game.findByRole('button', { name: 'Try again' });

  await userEvent.click(again);

  await waitFor(() => {
    expect(endSession.mock.calls).toStrictEqual([['ada'], ['ada']]);
  });
});
