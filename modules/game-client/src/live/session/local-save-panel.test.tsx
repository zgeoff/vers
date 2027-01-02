import { expect, mock, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import type { SaveLoad } from '@vers/device-contract';
import type { LocalSaveFiles, StorageAnswer } from '../../device/types';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildStubPlay } from '../../test-utils/build-stub-play';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

interface SetupConfig {
  readonly localSave?: Partial<LocalSaveFiles>;
  readonly storage?: StorageAnswer;
}

function setupTest(config: SetupConfig = {}) {
  const download = mock(() => Promise.resolve(true));
  const load = mock((_file: Blob) => Promise.resolve<SaveLoad>({ kind: 'loaded' }));
  const update = mock(() => Promise.resolve(true));
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/settings',
    play: buildStubPlay({
      kind: 'offline',
      localSave: { download, load, ...config.localSave },
    }),
    readStorage: () => Promise.resolve(config.storage ?? 'kept'),
    update,
  });

  const file = new File(['save'], 'vers.save');

  return { game, download, load, update, file, user: userEvent.setup() };
}

test('it offers a retry when the download is refused', async () => {
  const ctx = setupTest({ localSave: { download: () => Promise.resolve(false) } });

  const button = await ctx.game.findByRole('button', { name: 'Download your save' });

  await ctx.user.click(button);

  const failure = await ctx.game.findByRole('alert');

  expect(failure).toHaveTextContent('The download didn’t finish. Your game is unharmed.');
  expect(ctx.game.getByRole('button', { name: 'Retry the download' })).toBeEnabled();
});

test('it replaces the save only once the player agrees', async () => {
  const ctx = setupTest();

  const input = await ctx.game.findByLabelText('Save file');

  await ctx.user.upload(input, ctx.file);

  const agree = await ctx.game.findByRole('button', { name: 'Load this save' });

  expect(ctx.load).not.toHaveBeenCalled();

  await ctx.user.click(agree);

  expect(ctx.load.mock.calls[0]?.[0]).toBe(ctx.file);
});

test('it offers a download of the save that a load would replace', async () => {
  const ctx = setupTest();

  const input = await ctx.game.findByLabelText('Save file');

  await ctx.user.upload(input, ctx.file);

  const button = await ctx.game.findByRole('button', { name: 'Download your save' });

  await ctx.user.click(button);

  expect(ctx.download).toHaveBeenCalledTimes(1);
  expect(ctx.load).not.toHaveBeenCalled();
});

test('it keeps the save when the player cancels', async () => {
  const ctx = setupTest();

  const input = await ctx.game.findByLabelText('Save file');

  await ctx.user.upload(input, ctx.file);

  const button = await ctx.game.findByRole('button', { name: 'Cancel' });

  await ctx.user.click(button);

  expect(ctx.game.queryByText('Replace the save on this device?')).toBeNull();
  expect(ctx.load).not.toHaveBeenCalled();
});

test.each([
  ['not-a-save', 'That file isn’t a vers save. Nothing was replaced.'],
  ['damaged', 'That save is damaged. Download it again where it came from. Nothing was replaced.'],
  [
    'newer',
    'That save is from a newer version of the game. Update this one first. Nothing was replaced.',
  ],
  ['no-room', 'This device has no room for that save. Nothing was replaced.'],
  ['cannot-open', 'This device couldn’t open that save. Try again. Nothing was replaced.'],
] as const)('it says why a load is refused as %s', async (why, words) => {
  const ctx = setupTest({ localSave: { load: () => Promise.resolve({ kind: 'refused', why }) } });

  const input = await ctx.game.findByLabelText('Save file');

  await ctx.user.upload(input, ctx.file);

  const button = await ctx.game.findByRole('button', { name: 'Load this save' });

  await ctx.user.click(button);

  const failure = await ctx.game.findByRole('alert');

  expect(failure).toHaveTextContent(words);
});

test('it offers the update that a save from a newer version needs', async () => {
  const ctx = setupTest({
    localSave: { load: () => Promise.resolve({ kind: 'refused', why: 'newer' }) },
  });

  const input = await ctx.game.findByLabelText('Save file');

  await ctx.user.upload(input, ctx.file);

  const load = await ctx.game.findByRole('button', { name: 'Load this save' });

  await ctx.user.click(load);

  const button = await ctx.game.findByRole('button', { name: 'Update' });

  await ctx.user.click(button);

  expect(ctx.update).toHaveBeenCalledTimes(1);
});

test('it warns while the browser may delete the save', async () => {
  const ctx = setupTest({ storage: 'best-effort' });

  const warning = await ctx.game.findByRole('note');

  expect(warning).toHaveTextContent(
    'This browser may delete your save when it runs short of space. Keep a download.',
  );
});
