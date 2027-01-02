import { createWriter } from '../store/create-writer';
import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectPlayStoreCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it rejects a close prepared before the clock moved back and accepts the recalculated close',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.store.writeClock('owner', 5);

        const stale = await ctx.close(before, 'old', 13);

        host.expect(stale.kind).toBe('moved');

        const shifted = await ctx.read();

        host.expect(shifted.play.playedUntilMs).toBe(5);

        const retry = await ctx.close(shifted, 'new', 8);

        host.expect(retry.kind).toBe('saved');

        const saved = await ctx.read();

        host.expect(saved.play.playedUntilMs).toBe(8);
      },
    },
    {
      name: 'it preserves a later plan and the other avatar’s unsent time through a rebase',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const plan = { number: 2, repeats: null, afterDefeat: 'retry', atBreak: 'wait' } as const;

        await ctx.store.writePlan('a', 'a', plan);
        await ctx.reply(null, 11);

        const first = await ctx.read();

        host.expect(first.play.plan).toStrictEqual(plan);
        host.expect(first.sent.planNumber).toBe(0);

        const other = await ctx.read('b');

        await ctx.close(other, 'b1', 12);

        const [base] = ctx.signIn.bases;

        if (!base) {
          throw new Error('missing base');
        }

        const result = await ctx.store.writeBase(ctx.point(first), {
          ...base,
          nowMs: 13,
          timeLeftMs: null,
        });

        host.expect(result.kind).toBe('saved');

        const account = await ctx.store.readAccount('owner');

        host.expect(account?.undeliveredMs).toBe(3);
      },
    },
    {
      name: 'it keeps a reply and another avatar’s time when saving from an older read',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const read1 = await ctx.read();

        await ctx.close(read1, 'z', 13);

        const old = await ctx.read();
        const other = await ctx.read('b');

        await ctx.reply('z', 14);
        await ctx.close(other, 'b1', 15);
        await ctx.close(old, 'a1', 16);

        const snapshot1 = await ctx.read();

        host.expect(snapshot1.sent.lastStoredID).toBe('z');

        const snapshot2 = await ctx.store.readAccount('owner');

        host.expect(snapshot2?.undeliveredMs).toBe(6);

        const result10 = await ctx.close(old, 'duplicate', 17);

        host.expect(result10).toStrictEqual({ kind: 'moved' });
      },
    },
    {
      name: 'it retains acknowledged unpaid closes across absences and rejects a scan after restore',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const read2 = await ctx.read();

        const first = ctx.point(read2);

        await ctx.store.writeAbsence(first, 10);
        await ctx.store.writeAbsence(first, 11);
        await ctx.store.writeReturn(first, 13);
        await ctx.store.writeReturn(first, 14);

        const snapshot3 = await ctx.read();

        host.expect(snapshot3.summary.absence?.cutoffMs).toBe(13);

        const read3 = await ctx.read();

        await ctx.close(read3, 'z', 14);
        await ctx.reply('z', 15);

        const scan = await ctx.scan();
        const read4 = await ctx.read();

        const displayed = ctx.point(read4);

        await ctx.store.writeAbsence(displayed, 16);

        const read5 = await ctx.read();

        await ctx.close(read5, 'a', 19);
        await ctx.store.acknowledgeCloses(displayed, ['z']);

        const snapshot4 = await ctx.read();

        const rows = snapshot4.summary.closes;

        host.expect(rows.map((row) => [row.entryID, row.seen, row.state])).toStrictEqual([
          ['z', true, 'stored'],
          ['a', false, 'unsent'],
        ]);

        host.expect(rows[0]?.absenceID).not.toBe(rows[1]?.absenceID);

        await ctx.store.writeSignIn({
          ...ctx.signIn,
          nowMs: 20,
          bases: [],
          kept: [{ avatarID: 'a', historyID: 'a', lastStoredID: null }],
        });

        const result11 = await ctx.store.writePaid(scan);

        host.expect(result11).toStrictEqual({ kind: 'moved' });

        const snapshot5 = await ctx.read();

        host
          .expect(snapshot5.summary.closes.map((row) => row.state))
          .toStrictEqual(['unsent', 'unsent']);

        await ctx.reply('a', 21);

        const read6 = await ctx.scan();

        await ctx.store.writePaid(read6);

        const snapshot6 = await ctx.read();

        host.expect(snapshot6.summary.closes.map((row) => row.entryID)).toStrictEqual(['a']);
      },
    },
    {
      name: 'it keeps later play through a scan and never reuses a removed generation',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const read7 = await ctx.read();

        await ctx.close(read7, 'z', 13);
        await ctx.reply('z', 14);

        const scan = await ctx.scan();

        await ctx.store.removeSent(15);

        const read8 = await ctx.read();

        await ctx.close(read8, 'a', 17);

        const result12 = await ctx.store.writePaid(scan);

        host.expect(result12).toStrictEqual({ kind: 'saved' });

        const snapshot7 = await ctx.read();

        host
          .expect(snapshot7.summary.closes.map((row) => [row.entryID, row.position]))
          .toStrictEqual([['a', 2]]);

        await ctx.store.removeAccount(ctx.signIn, []);
        await ctx.store.writeSignIn(ctx.signIn);

        const result13 = await ctx.store.writePaid(scan);

        host.expect(result13).toStrictEqual({ kind: 'moved' });
      },
    },
    {
      name: 'it keeps the avatars and notices in ID order',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        const notices = ['n2', 'n1'].map((id) => ({
          id,
          accountID: 'owner',
          avatarID: null,
          reason: 'restored',
          lost: null,
        }));

        await ctx.store.writeSignIn({
          ...ctx.signIn,
          bases: ctx.signIn.bases.toReversed(),
          notices,
        });

        const avatars = await ctx.store.readAvatars('owner');
        const saved = await ctx.store.readNotices('owner');

        host.expect(avatars.map((row) => row.identity.avatarID)).toStrictEqual(['a', 'b']);
        host.expect(saved).toStrictEqual(notices.toReversed());
      },
    },
    {
      name: 'it rolls back a sign-in when its second base fails to save',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.store.readAvatars('owner');

        host.failPut(1);

        const result14 = await ctx.store.writeSignIn({ ...ctx.signIn, signInNumber: 2 });

        host.expect(result14).toStrictEqual({
          kind: 'cannot-save',
        });

        const result15 = await ctx.store.readAvatars('owner');

        host.expect(result15).toStrictEqual(before);

        const snapshot8 = await ctx.store.readAccount('owner');

        host.expect(snapshot8?.signInNumber).toBe(1);
      },
    },
    ...['a base twice', 'a kept avatar twice', 'a base that is also kept'].map(
      (repeated): PlayStoreCase => ({
        name: `it refuses a sign-in that names ${repeated} and changes nothing`,
        run: async (host) => {
          const opened = await host.open();

          const ctx = createStoreScenario(opened);

          await ctx.store.writeSignIn(ctx.signIn);

          const before = await ctx.store.readAvatars('owner');

          const base = ctx.signIn.bases.slice(0, 1);
          const kept = [{ avatarID: 'a', historyID: 'a', lastStoredID: null }];

          const lists = new Map([
            ['a base twice', { bases: [...base, ...base], kept: [] }],
            ['a kept avatar twice', { bases: [], kept: [...kept, ...kept] }],
            ['a base that is also kept', { bases: base, kept }],
          ]);

          const answer = await ctx.store.writeSignIn({
            ...ctx.signIn,
            ...lists.get(repeated),
            signInNumber: 2,
          });

          const after = await ctx.store.readAvatars('owner');
          const account = await ctx.store.readAccount('owner');

          host.expect(answer).toStrictEqual({ kind: 'moved' });
          host.expect(after).toStrictEqual(before);
          host.expect(account?.signInNumber).toBe(1);
        },
      }),
    ),
    {
      name: 'it rejects the old writer even when the same IDs return',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);
        const old = createWriter(ctx.store, 'owner');

        await old.writeSignIn(ctx.signIn);

        const read9 = await ctx.read();

        const point = ctx.point(read9);
        const current = createWriter(ctx.store, 'owner');

        await current.removeAccount(ctx.signIn, []);

        const replacement = createWriter(ctx.store, 'owner');

        await replacement.writeSignIn(ctx.signIn);

        const stale = await current.writeAbsence(point, 14);

        host.expect(stale).toStrictEqual({ kind: 'moved' });

        const result16 = await old.writeAbsence(point, 15);

        host.expect(result16).toStrictEqual({ kind: 'moved' });

        const saved = await ctx.read();

        host.expect(saved.summary.absence).toBeNull();
      },
    },
    {
      name: 'it checks the writer again after reading a pending input',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);
        const old = createWriter(ctx.store, 'owner');

        await old.writeSignIn(ctx.signIn);

        const input = {
          ...ctx.signIn,
          signInNumber: 2,
          get notices() {
            createWriter(ctx.store, 'owner');

            return [];
          },
        };

        const result17 = await old.writeSignIn(input);

        host.expect(result17).toStrictEqual({ kind: 'moved' });

        const saved = await ctx.store.readAccount('owner');

        host.expect(saved?.signInNumber).toBe(1);
      },
    },
    {
      name: 'it blocks delivery across a compacted gap and keeps the loss notice separate',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.store.writeAbsence(ctx.point(before), 10);
        await ctx.close(before, 'z', 13);
        await ctx.reply('z', 14);
        await ctx.store.removeSent(15);

        const stored = await ctx.read();

        await ctx.close(stored, 'a', 17);
        await ctx.reply(null, 18, true);

        const ended = await ctx.read();

        host.expect(ended.sent.endedBy).toBe('missing-link');

        const links = await ctx.store.readUnsent('a');

        host.expect(links).toStrictEqual([]);

        const [base] = ctx.signIn.bases;

        if (!base) {
          throw new Error('missing base');
        }

        const notice = {
          id: 'z',
          accountID: 'owner',
          avatarID: 'a',
          reason: 'missing-link',
          lost: { fights: 2, playedMs: 6 },
        };

        await ctx.store.writeBase(ctx.point(ended), {
          ...base,
          notices: [notice],
          nowMs: 19,
          timeLeftMs: null,
        });

        const reset = await ctx.read();

        host.expect(reset.summary.closes.map((row) => row.state)).toStrictEqual(['lost', 'lost']);

        await ctx.store.acknowledgeCloses(ctx.point(ended), ['z']);

        const notices = await ctx.store.readNotices('owner');

        host.expect(notices).toStrictEqual([notice]);

        await ctx.store.removeNotice('z');

        const dismissed = await ctx.read();

        host.expect(dismissed.summary.closes.map((row) => row.entryID)).toStrictEqual(['a']);
      },
    },
    {
      name: 'it keeps both avatars on the same clock and rejects stale saves while leaving',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.close(before, 'z', 13);
        await ctx.reply('z', 15);
        await ctx.store.writeClock('owner', 5);

        const avatars = await ctx.store.readAvatars('owner');

        host
          .expect(avatars.map((row) => [row.play.playedUntilMs, row.sent.newsAtMs]))
          .toStrictEqual([
            [3, 5],
            [0, 0],
          ]);

        await ctx.store.writeLeaving('owner');

        const answer = await ctx.store.writePlaying('owner', 'a');

        host.expect(answer).toStrictEqual({ kind: 'ended' });

        const removal = await ctx.store.removeAccount({ accountID: 'owner', signInNumber: 0 }, []);

        host.expect(removal).toStrictEqual({ kind: 'moved' });

        const retained = await ctx.store.readAvatars('owner');

        host.expect(retained).toStrictEqual(avatars);
      },
    },
    {
      name: 'it does not infer loss from an empty scan or accept payment for unsent play',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.close(before, 'z', 13);

        const scan = await ctx.scan();

        await ctx.store.writePaid(scan);
        await ctx.reply('z', 14);
        await ctx.store.writePaid({ ...scan, paidEntryIDs: [] });

        const foreign = await ctx.store.writePaid({ ...scan, accountID: 'guest' });

        host.expect(foreign).toStrictEqual({ kind: 'moved' });

        const saved = await ctx.read();

        host
          .expect(saved.summary.closes.map((row) => [row.state, row.xp, row.kills]))
          .toStrictEqual([['stored', 13, 2]]);
      },
    },
    {
      name: 'it keeps both cutoffs when another absence starts before catch-up finishes',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        const point = ctx.point(before);

        await ctx.store.writeAbsence(point, 10);

        const first = await ctx.read();

        await ctx.store.writeAbsence(point, 11);
        await ctx.store.writeReturn(point, 13);
        await ctx.store.writeReturn(point, 14);
        await ctx.store.writeAbsence(point, 15);

        const second = await ctx.read();

        await ctx.store.writeReturn(point, 16);
        await ctx.close(before, 'z', 20);

        const afterFirst = await ctx.read();

        await ctx.close(afterFirst, 'a', 20);

        const afterSecond = await ctx.read();

        await ctx.close(afterSecond, 'b', 20);

        const saved = await ctx.read();

        host.expect(first.summary.absence?.id).not.toBe(second.summary.absence?.id);

        host
          .expect(saved.summary.closes.map((close) => close.absenceID))
          .toStrictEqual([
            first.summary.absence?.id ?? null,
            second.summary.absence?.id ?? null,
            null,
          ]);
      },
    },
  ];
}
