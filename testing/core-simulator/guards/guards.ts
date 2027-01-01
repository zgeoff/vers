import type { Guard } from './types';

const retryTests = 'situations/wait-for-retry.test.ts';
const payTests = 'situations/wait-for-pay.test.ts';
const awayTests = 'situations/play-offline.test.ts';
const updateTests = 'situations/release-longer-fights.test.ts';
const gearTests = 'situations/gear/win-gear.test.ts';
const worldTests = 'create-world.test.ts';

export const guards: ReadonlyArray<Guard> = [
  {
    patch: 'worn-right',
    file: gearTests,
    test: 'it takes no fight in a sword that the avatar gave back and then sold',
    assertion: 'expect(reply.outcome).toStrictEqual({',
  },
  {
    patch: 'sign-out-rights',
    file: gearTests,
    test: 'it frees a readied item at sign-out, and goes on with the worn one after the next sign-in',
    assertion: "expect(burns).toStrictEqual(['done', 'in-use']);",
  },
  {
    // the device cuts as it reads the links and as it builds the request, so the patch takes out both
    patch: 'long-delivery',
    file: awayTests,
    test: 'it fills one request with a long time away, up to its limit',
    assertion: 'expect(size).toBeWithin(258_145, 262_145);',
  },
  {
    // the check of the entry before hides a wrong order, so the patch takes out both
    patch: 'settlement-order',
    file: payTests,
    test: 'it pays no later fight while the check of the first one is blocked',
    assertion: 'expect(early).toStrictEqual(entries.slice(0, 2));',
  },
  {
    // the check of the entry before hides a second check, so the patch takes out both
    patch: 'settled-mark',
    file: payTests,
    test: 'it checks a fight that paid nothing once, even after the game restarts',
    assertion: 'expect(checked).toStrictEqual(entries);',
  },
  {
    // one check at a time hides a late proof, so the patch takes out both
    patch: 'late-proof',
    file: payTests,
    test: 'it pays a fight once when its proof comes back after later play has landed',
    assertion: 'expect(early).toStrictEqual(entries.slice(0, 2));',
  },
  {
    // the search for the last link stored hides the check of the whole request
    patch: 'stored-links',
    file: worldTests,
    test: 'it returns no-answer after storage and sends the same close once on retry',
    assertion: "expect(sendAllResult2).toStrictEqual({ kind: 'sent' });",
  },
  {
    patch: 'stored-links',
    file: worldTests,
    test: 'it requests missing play, stores concurrent starts once and pays only on close',
    assertion: "expect(reply.outcome.kind).toBe('landed');",
  },
  {
    // the game checks which entry a proof is for, and that hides a proof of a changed one
    patch: 'false-result',
    file: 'situations/links/rebuild-links.test.ts',
    test: 'it holds a fight that states an XP one higher, and pays nothing for it',
    assertion: 'expect(opened.news.isHeld).toBe(true);',
  },
  {
    patch: 'link-order',
    file: 'situations/links/deliver-links.test.ts',
    test: 'it refuses an opening that goes back to an earlier one, and still pays the honest play',
    assertion: 'expect(refused).toStrictEqual({',
  },
  {
    patch: 'leave-stops-repeat',
    file: worldTests,
    test: 'it queues leave during catch-up and stops only a saved stage',
    assertion: 'expect(required(stopped.plan).repeats).toBeNull();',
  },
  {
    patch: 'lost-answer-retry',
    file: retryTests,
    test: 'it tries replay again after ten lost answers, and pays the fight once',
    assertion: 'expect(waits).toStrictEqual([',
  },
  {
    patch: 'busy-retry',
    file: worldTests,
    test: 'it drains a mixed outage after missing and delayed delivery and busy proof',
    assertion: 'expect(waitedMs).toBe(1000);',
  },
  {
    patch: 'open-steps',
    file: awayTests,
    test: 'it drops the steps of a paid fight, and keeps its entries and the steps of an open one',
    assertion: 'expect(after.openStage).toStrictEqual(before.openStage);',
  },
  {
    // the ended history hides the check of the avatar, so the patch takes out both
    patch: 'deleted-avatar',
    file: 'situations/sign-in/delete-avatar.test.ts',
    test: 'it takes no play for a deleted avatar from a device that still held it',
    assertion: 'expect(late).toStrictEqual({',
  },
  {
    patch: 'restart-scan',
    file: retryTests,
    test: 'it pays a stored fight after the game restarts, with no more play sent',
    assertion: 'expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);',
  },
  {
    patch: 'stored-node',
    file: awayTests,
    test: 'it keeps what a player saw of a node after the key root is replaced',
    assertion: 'expect(again).toStrictEqual(seen);',
  },
  {
    patch: 'own-rules',
    file: updateTests,
    test: 'it ends and pays an open fight on its own rules after an update, and starts the next on the new ones',
    assertion: 'expect(paid.map((row) => row.xp)).toStrictEqual([45, 55]);',
  },
  {
    patch: 'closing-days',
    file: updateTests,
    test: 'it takes the end of an open fight after its rules expire, and no new fight on them',
    assertion: 'expect(next.outcome).toStrictEqual({',
  },
];
