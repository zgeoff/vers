import { createWriter } from '../create-memory-play-store';
import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectWriterCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it never claims back from a newer writer once stopped after a failed claim',
      run: async (host) => {
        const root = await host.open();

        const ctx = createStoreScenario(root);

        await ctx.store.writeSignIn(ctx.signIn);

        let current = true;

        host.failPut(0);

        const stopped = createWriter(root, 'owner', () => current);

        await stopped.readAccount('owner');

        current = false;

        const reopened = await host.reopen();

        const newer = createWriter(reopened, 'owner');

        await newer.writePlaying('owner', 'a');
        await stopped.readAvatars('owner');

        const late = await stopped.writePlaying('owner', 'b');
        const next = await newer.writePlaying('owner', 'a');
        const account = await newer.readAccount('owner');

        host.expect(late).toStrictEqual({ kind: 'moved' });
        host.expect(next).toStrictEqual({ kind: 'saved' });
        host.expect(account?.playingAvatarID).toBe('a');
      },
    },
    {
      name: 'it leaves a newer writer in place when an older one stops as soon as it starts',
      run: async (host) => {
        const root = await host.open();

        const ctx = createStoreScenario(root);

        await ctx.store.writeSignIn(ctx.signIn);

        let current = true;
        const stopped = createWriter(root, 'owner', () => current);

        current = false;

        const reopened = await host.reopen();

        const newer = createWriter(reopened, 'owner');

        await newer.writePlaying('owner', 'a');

        const late = await stopped.writePlaying('owner', 'b');
        const next = await newer.writePlaying('owner', 'a');

        host.expect(late).toStrictEqual({ kind: 'moved' });
        host.expect(next).toStrictEqual({ kind: 'saved' });
      },
    },
    {
      name: 'it leaves a newer writer in place when a read follows a failed claim',
      run: async (host) => {
        const root = await host.open();

        const ctx = createStoreScenario(root);

        await ctx.store.writeSignIn(ctx.signIn);

        const avatar = await ctx.read();

        host.failPut(0);

        const failed = createWriter(root, 'owner');

        await failed.readAccount('owner');

        const reopened = await host.reopen();

        const newer = createWriter(reopened, 'owner');

        await newer.writePlaying('owner', 'a');

        const avatars = await failed.readAvatars('owner');

        await failed.readAvatar('a');
        await failed.readUnsent('a');
        await failed.readUnsentSummary('owner');
        await failed.readNotices('owner');

        const isStored = await failed.hasStored(avatar);
        const next = await newer.writePlaying('owner', 'b');

        host.expect(avatars.length).toBe(2);
        host.expect(isStored).toBe(false);
        host.expect(next).toStrictEqual({ kind: 'saved' });
      },
    },
    {
      name: 'it claims again on the next write after a failed claim',
      run: async (host) => {
        const root = await host.open();

        const ctx = createStoreScenario(root);

        await ctx.store.writeSignIn(ctx.signIn);

        host.failPut(0);

        const writer = createWriter(root, 'owner');

        const failed = await writer.writePlaying('owner', 'a');
        const before = await ctx.read();
        const unclaimed = await writer.hasStored(before);
        const retried = await writer.writePlaying('owner', 'a');
        const after = await ctx.read();
        const claimed = await writer.hasStored(after);
        const reopened = await host.reopen();
        const account = await reopened.readAccount('owner');

        host.expect(failed).toStrictEqual({ kind: 'cannot-save' });
        host.expect(unclaimed).toBe(false);
        host.expect(retried).toStrictEqual({ kind: 'saved' });
        host.expect(claimed).toBe(true);
        host.expect(account?.playingAvatarID).toBe('a');
      },
    },
  ];
}
