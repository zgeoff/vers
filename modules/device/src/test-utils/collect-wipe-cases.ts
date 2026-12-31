import { createWriter } from '../create-memory-play-store';
import type { PlayStore } from '../types';
import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectWipeCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it keeps the play when the app opens a store of its own format',
      run: async (host) => {
        const first = await host.open(7);

        await setupTest(first);

        const reopened = await host.reopen(7);

        const writer = createWriter(reopened, 'owner');

        const opened = await writer.open();
        const saved = await readAll(writer);

        host.expect(opened).toStrictEqual({ kind: 'saved' });
        host.expect(saved.avatars).toStrictEqual(['a', 'b']);
        host.expect(saved.links).toStrictEqual(['z']);
        host.expect(saved.account?.playingAvatarID).toBe('a');
        host.expect(saved.notices).toStrictEqual([]);
      },
    },
    {
      name: 'it drops the play of an older format, keeps the sign-in and tells the player once',
      run: async (host) => {
        const first = await host.open(7);

        await setupTest(first);

        const reopened = await host.reopen(8);

        const writer = createWriter(reopened, 'owner');

        const opened = await writer.open();
        const saved = await readAll(writer);

        host.expect(opened).toStrictEqual({ kind: 'saved' });
        host.expect(saved.avatars).toStrictEqual([]);
        host.expect(saved.links).toStrictEqual([]);

        host.expect(saved.account).toStrictEqual({
          accountID: 'owner',
          signInNumber: 1,
          playingAvatarID: null,
          timeLeftMs: null,
          repliedAtMs: 10,
          undeliveredMs: 0,
          clockSeenMs: 13,
          isLeaving: false,
        });

        host.expect(saved.notices).toStrictEqual([
          {
            id: 'game-changed-owner',
            accountID: 'owner',
            avatarID: null,
            reason: 'game-changed',
            lost: null,
          },
        ]);
      },
    },
    {
      name: 'it shows a dismissed wipe notice no more after a restart',
      run: async (host) => {
        const first = await host.open(7);

        await setupTest(first);

        const wiped = await host.reopen(8);

        const writer = createWriter(wiped, 'owner');

        await writer.removeNotice('game-changed-owner');

        const reopened = await host.reopen(8);

        const second = createWriter(reopened, 'owner');

        const notices = await second.readNotices('owner');

        host.expect(notices).toStrictEqual([]);
      },
    },
    {
      name: 'it leaves one notice after two wipes that the player saw nothing of',
      run: async (host) => {
        const first = await host.open(7);

        await setupTest(first);

        const second = await host.reopen(8);

        await createWriter(second, 'owner').open();

        const third = await host.reopen(9);

        const writer = createWriter(third, 'owner');

        await writer.open();

        const notices = await writer.readNotices('owner');

        host.expect(notices.map((notice) => notice.id)).toStrictEqual(['game-changed-owner']);
      },
    },
    ...[0, 1, 2].map((index): PlayStoreCase => ({
      name: `it keeps the older play whole when put ${index} of its wipe fails, and wipes on the next start`,
      run: async (host) => {
        const first = await host.open(7);

        await setupTest(first);

        const failing = await host.reopen(8);

        host.failPut(index);

        const failed = createWriter(failing, 'owner');

        const refused = await failed.open();
        const kept = await readAll(failing);
        const reopened = await host.reopen(8);

        const next = createWriter(reopened, 'owner');

        const opened = await next.open();
        const wiped = await readAll(next);

        host.expect(refused).toStrictEqual({ kind: 'cannot-save' });
        host.expect(kept.avatars).toStrictEqual(['a', 'b']);
        host.expect(kept.links).toStrictEqual(['z']);
        host.expect(kept.notices).toStrictEqual([]);
        host.expect(opened).toStrictEqual({ kind: 'saved' });
        host.expect(wiped.avatars).toStrictEqual([]);
        host.expect(wiped.notices.length).toBe(1);
      },
    })),
    {
      name: 'it leaves the play of a newer format as it is, and saves nothing over it',
      run: async (host) => {
        const first = await host.open(8);

        await setupTest(first);

        const older = await host.reopen(7);

        const writer = createWriter(older, 'owner');

        const opened = await writer.open();
        const late = await writer.writePlaying('owner', 'b');
        const saved = await readAll(older);

        host.expect(opened).toStrictEqual({ kind: 'newer' });
        host.expect(late).toStrictEqual({ kind: 'cannot-save' });
        host.expect(saved.avatars).toStrictEqual(['a', 'b']);
        host.expect(saved.account?.playingAvatarID).toBe('a');
      },
    },
  ];
}

async function setupTest(root: PlayStore) {
  const ctx = createStoreScenario(root);

  await ctx.store.writeSignIn(ctx.signIn);
  await ctx.store.writePlaying('owner', 'a');

  const avatar = await ctx.read();

  await ctx.close(avatar, 'z', 13);
}

async function readAll(store: PlayStore) {
  const avatars = await store.readAvatars('owner');
  const links = await store.readUnsent('a');
  const account = await store.readAccount('owner');
  const notices = await store.readNotices('owner');

  return {
    avatars: avatars.map((avatar) => avatar.identity.avatarID),
    links: links.map((link) => (link.kind === 'entry' ? link.entry.id : link.step.id)),
    account,
    notices,
  };
}
