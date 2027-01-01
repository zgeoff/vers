import { expect, mock, test } from 'bun:test';
import type { Ask, Consent } from '@vers/ledger-contract';
import { submitWithQuestion } from './submit-with-question';

function setupTest() {
  const ask: Ask = {
    key: 'sword',
    moves: [
      {
        kind: 'burn',
        from: { kind: 'avatar', avatarID: 'sage' },
        goods: { items: ['sword'], counts: [] },
      },
    ],
  };

  const yes: Consent = { by: 'sage', untilMs: 1, signature: 'signed' };
  const waits: Array<number> = [];
  const sent: Array<Consent | null> = [];

  return {
    ask,
    yes,
    waits,
    sent,
    needsYes: { kind: 'needs-yes', ask },
    askPlayer: mock((_ask: Ask): Promise<Consent | null> => Promise.resolve(yes)),
    clock: {
      sleep: (waitMs: number) => {
        waits.push(waitMs);

        return Promise.resolve();
      },
    },

    // answers each call in turn
    script: (answers: ReadonlyArray<{ kind: string; ask?: Ask }>) => (given: Consent | null) => {
      sent.push(given);

      const answer = answers[sent.length - 1];

      return answer ? Promise.resolve(answer) : Promise.reject(new Error('One call too many'));
    },
  };
}

test('it asks for the exact moves, and sends the yes', async () => {
  const ctx = setupTest();

  const answer = await submitWithQuestion(ctx, ctx.script([ctx.needsYes, { kind: 'done' }]));

  expect(answer).toStrictEqual({ kind: 'done' });
  expect(ctx.askPlayer.mock.calls).toStrictEqual([[ctx.ask]]);
  expect(ctx.sent).toStrictEqual([null, ctx.yes]);
});

test('it sends nothing more when the player does not agree', async () => {
  const ctx = setupTest();

  const answer = await submitWithQuestion(
    { clock: ctx.clock, askPlayer: () => Promise.resolve(null) },
    ctx.script([ctx.needsYes]),
  );

  expect(answer).toStrictEqual({ kind: 'cancelled' });
  expect(ctx.sent).toStrictEqual([null]);
});

test('it asks nothing when the first answer is final', async () => {
  const ctx = setupTest();

  const answer = await submitWithQuestion(ctx, ctx.script([{ kind: 'unknown' }]));

  expect(answer).toStrictEqual({ kind: 'unknown' });
  expect(ctx.askPlayer).not.toHaveBeenCalled();
});

test('it sends the same yes again after 1, 2 and 4 seconds with no answer', async () => {
  const ctx = setupTest();
  const lost = { kind: 'unknown' };

  const answer = await submitWithQuestion(ctx, ctx.script([ctx.needsYes, lost, lost, lost, lost]));

  expect(answer).toStrictEqual(lost);
  expect(ctx.sent).toStrictEqual([null, ctx.yes, ctx.yes, ctx.yes, ctx.yes]);
  expect(ctx.waits).toStrictEqual([1000, 2000, 4000]);
});

test('it asks once more when a yes is refused, and then says that something is broken', async () => {
  const ctx = setupTest();
  const paying = submitWithQuestion(ctx, ctx.script([ctx.needsYes, ctx.needsYes, ctx.needsYes]));

  await expect(paying).rejects.toThrow();

  expect(ctx.askPlayer).toHaveBeenCalledTimes(2);
});
