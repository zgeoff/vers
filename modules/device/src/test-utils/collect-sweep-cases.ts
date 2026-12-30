import type { PlayStore } from '../types';
import { buildAccountSignIn } from './build-account-sign-in';
import { buildEntryLink } from './build-entry-link';
import { buildReply } from './build-reply';
import type { PlayStoreCase } from './types';

const point = { avatarID: 'a', historyID: 'ha' } as const;

export function collectSweepCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it forgets every removed link past one page, so a resend from one counts the avatar anew',
      run: async (host) => {
        const store = await host.open();

        await writeEntries(store);

        await store.writeReply({ ...point, reply: buildReply('landed', 'a-599'), nowMs: 701 });
        await store.removeSent(10_000);
        await store.writeReply({ ...point, reply: buildReply('resend', 'a-550'), nowMs: 702 });

        const avatar = await store.readAvatar('a');
        const account = await store.readAccount('owner');

        host.expect(avatar?.sent.endedBy).toBe('missing-link');
        host.expect(account?.undeliveredMs).toBe(600);
      },
    },
    {
      name: 'it lets play reuse the ID of a link past one page after a rollback dropped it',
      run: async (host) => {
        const store = await host.open();
        const signIn = await writeEntries(store);

        const [base] = signIn.bases;

        const rolledBack = await store.writeBase(
          { ...point, lastLinkID: 'a-599' },
          {
            ...base,
            play: { ...base.play, lastLinkID: 'a-000', tipEntryID: 'a-000', playedUntilMs: 701 },
            sent: { ...base.sent, lastStoredID: 'a-000' },
            timeLeftMs: null,
            nowMs: 701,
          },
        );

        const reused = await store.writeLinks(
          { ...point, lastLinkID: 'a-000' },
          {
            links: [buildEntryLink('a-550', { ...point, previousID: 'a-000' })],
            puts: [],
            play: { ...base.play, lastLinkID: 'a-550', tipEntryID: 'a-550', playedUntilMs: 702 },
            nowMs: 702,
          },
        );

        host.expect(rolledBack).toStrictEqual({ kind: 'saved' });
        host.expect(reused).toStrictEqual({ kind: 'saved' });
      },
    },
  ];
}

async function writeEntries(store: PlayStore) {
  const signIn = buildAccountSignIn({ ...point, accountID: 'owner' });

  await store.writeSignIn(signIn);

  // Pages are read in ID order, so the padding keeps a-550 on the second one
  const ids = Array.from({ length: 600 }, (_, index) => `a-${String(index).padStart(3, '0')}`);

  await store.writeLinks(
    { ...point, lastLinkID: null },
    {
      links: ids.map((id, index) =>
        buildEntryLink(id, { ...point, previousID: ids[index - 1] ?? '' }),
      ),
      puts: [],
      play: {
        ...signIn.bases[0].play,
        lastLinkID: 'a-599',
        tipEntryID: 'a-599',
        playedUntilMs: 610,
      },
      nowMs: 700,
    },
  );

  return signIn;
}
