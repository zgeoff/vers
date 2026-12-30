import { createWriter } from '../create-memory-play-store';
import type { PlayStore, StoreAnswer } from '../types';
import { buildAccountSignIn } from './build-account-sign-in';
import { buildEntryLink } from './build-entry-link';
import { buildReply } from './build-reply';
import type { PlayStoreCase } from './types';

const point = { avatarID: 'z', historyID: 'hz' } as const;

export function collectOwnerCases(): ReadonlyArray<PlayStoreCase> {
  return [
    ...collectOtherWrites().map((refused): PlayStoreCase => ({
      name: `it refuses ${refused.name} for an account that the writer isn't bound to`,
      run: async (host) => {
        const store = await host.open();

        await writeAccounts(store);

        const before = await readOther(store);
        const answer = await refused.write(createWriter(store, 'owner'));
        const reopened = await host.reopen();
        const after = await readOther(reopened);

        host.expect(before.notices.length).toBe(1);
        host.expect(answer).toStrictEqual({ kind: 'moved' });
        host.expect(after).toStrictEqual(before);
      },
    })),
    {
      name: 'it confirms stored play only to the writer bound to its account',
      run: async (host) => {
        const store = await host.open();

        await writeAccounts(store);

        const owner = createWriter(store, 'owner');

        const theirs = await readSavedAvatar(owner);
        const isStoredForOwner = await owner.hasStored(theirs);

        const next = createWriter(store, 'other');

        const own = await readSavedAvatar(next);
        const isStoredForOther = await next.hasStored(own);

        host.expect(isStoredForOwner).toBe(false);
        host.expect(isStoredForOther).toBe(true);
      },
    },
    {
      name: "it keeps another account's sent links when the bound writer removes its own",
      run: async (host) => {
        const store = await host.open();

        await writeAccounts(store);

        const owner = createWriter(store, 'owner');

        const removed = await owner.removeSent(10_000);

        const next = createWriter(store, 'other');

        await next.writeReply({ ...point, reply: buildReply('resend', 'z1'), nowMs: 30 });

        const avatar = await next.readAvatar('z');
        const unsent = await next.readUnsent('z');

        host.expect(removed).toStrictEqual({ kind: 'saved' });
        host.expect(avatar?.sent.endedBy).toBeNull();
        host.expect(unsent).toStrictEqual([buildEntryLink('z2', { ...point, previousID: 'z1' })]);
      },
    },
  ];
}

interface OtherWrite {
  readonly name: string;
  readonly write: (store: PlayStore) => Promise<StoreAnswer>;
}

const other = { ...point, accountID: 'other' } as const;

function collectOtherWrites(): ReadonlyArray<OtherWrite> {
  const signIn = buildAccountSignIn(other);
  const [base] = signIn.bases;

  return [
    { name: 'a sign-out', write: (store) => store.writeLeaving('other') },
    { name: 'a clock change', write: (store) => store.writeClock('other', 15) },
    { name: 'the choice of an avatar', write: (store) => store.writePlaying('other', 'z') },
    { name: 'the removal of a notice', write: (store) => store.removeNotice('theirs') },
    { name: 'the removal of a history', write: (store) => store.removeHistory('hz', null) },
    {
      name: 'the removal of the account',
      write: (store) => store.removeAccount({ accountID: 'other', signInNumber: 1 }, []),
    },
    {
      name: 'a new base',
      write: (store) =>
        store.writeBase(
          { ...point, lastLinkID: 'z2' },
          {
            ...base,
            play: { ...base.play, lastLinkID: 'z2', tipEntryID: 'z2', playedUntilMs: 12 },
            sent: { ...base.sent, lastStoredID: 'z2' },
            timeLeftMs: null,
            nowMs: 30,
          },
        ),
    },
    {
      name: 'a sign-in',
      write: (store) => store.writeSignIn({ ...signIn, bases: [], signInNumber: 2, nowMs: 30 }),
    },
  ];
}

async function writeAccounts(store: PlayStore) {
  const signIn = buildAccountSignIn(other);
  const play = signIn.bases[0].play;

  await store.writeSignIn(
    buildAccountSignIn({ accountID: 'owner', avatarID: 'a', historyID: 'ha' }),
  );

  await store.writeSignIn({
    ...signIn,
    notices: [{ id: 'theirs', accountID: 'other', avatarID: null, reason: 'restored', lost: null }],
  });

  await store.writeLinks(
    { ...point, lastLinkID: null },
    {
      links: [buildEntryLink('z1', { ...point, previousID: '' })],
      puts: [],
      play: { ...play, lastLinkID: 'z1', tipEntryID: 'z1', playedUntilMs: 11 },
      nowMs: 20,
    },
  );

  await store.writeLinks(
    { ...point, lastLinkID: 'z1' },
    {
      links: [buildEntryLink('z2', { ...point, previousID: 'z1' })],
      puts: [],
      play: { ...play, lastLinkID: 'z2', tipEntryID: 'z2', playedUntilMs: 12 },
      nowMs: 20,
    },
  );

  await store.writeReply({ ...point, reply: buildReply('landed', 'z2'), nowMs: 21 });
}

async function readOther(store: PlayStore) {
  const account = await store.readAccount('other');
  const avatar = await store.readAvatar('z');
  const notices = await store.readNotices('other');

  return { account, avatar, notices };
}

async function readSavedAvatar(store: PlayStore) {
  const avatar = await store.readAvatar('z');

  if (!avatar) {
    throw new Error('The case saved no avatar z');
  }

  return avatar;
}
