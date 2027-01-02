import { expect, mock, onTestFinished, test } from 'bun:test';
import { waitFor, within } from '@testing-library/react';
import { systemClock } from '@zgeoff/std';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildStubPlay } from '../test-utils/build-stub-play';
import { createStubDevice } from '../test-utils/create-stub-device';
import { mountGame } from './mount-game';

test('it says that something went wrong and reports it when a screen breaks', async () => {
  const cause = new Error('no such call');

  const recordFault = mock((_: unknown) => {});
  const container = document.createElement('div');
  const copy = { isSaved: true, hasUpdate: false };

  const stub = createStubDevice(buildMockAvatar(), {
    setVisible: () => Promise.reject(cause),
  });

  document.body.append(container);

  onTestFinished(() => {
    container.remove();
  });

  const unmount = mountGame(container, {
    device: stub.device,
    play: buildStubPlay(),
    address: {
      read: () => '/codex',
      buildHref: (path) => path,
      open: () => {},
      replace: () => {},
      subscribe: () => () => {},
    },
    clock: systemClock,
    choice: { read: () => 'sage', write: () => {} },
    openSignIn: () => Promise.resolve(true),
    openAccount: () => Promise.resolve(true),
    takeSignOut: () => null,
    endSession: () => Promise.resolve(true),
    copy: { read: () => copy, subscribe: () => () => {}, update: () => Promise.resolve(true) },
    readStorage: () => Promise.resolve('kept'),
    scene: 'on',
    recordFault,
    recordEvent: () => {},
  });

  onTestFinished(unmount);

  await waitFor(() => {
    expect(
      within(container).getByRole('heading', { name: 'Something went wrong' }),
    ).toBeInTheDocument();
  });

  expect(recordFault.mock.calls).toStrictEqual([[cause]]);
});

test('it opens the map in place of a fight that a reload would start', () => {
  const container = document.createElement('div');
  const copy = { isSaved: true, hasUpdate: false };
  const replaced: Array<string> = [];

  const unmount = mountGame(container, {
    device: createStubDevice(buildMockAvatar()).device,
    play: buildStubPlay(),
    address: {
      read: () => '/explore/current',
      buildHref: (path) => path,
      open: () => {},
      replace: (path) => {
        replaced.push(path);
      },
      subscribe: () => () => {},
    },
    clock: systemClock,
    choice: { read: () => null, write: () => {} },
    openSignIn: () => Promise.resolve(true),
    openAccount: () => Promise.resolve(true),
    takeSignOut: () => null,
    endSession: () => Promise.resolve(true),
    copy: { read: () => copy, subscribe: () => () => {}, update: () => Promise.resolve(true) },
    readStorage: () => Promise.resolve('kept'),
    scene: 'on',
    recordFault: () => {},
    recordEvent: () => {},
  });

  onTestFinished(unmount);

  expect(replaced).toStrictEqual(['/explore']);
});
