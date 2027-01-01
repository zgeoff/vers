import { expect, test } from 'bun:test';
import type { FeatureAnswer, FeatureCall } from '@vers/feature-contract';
import { isRecord } from '@zgeoff/std';
import { callWithYes } from './call-with-yes';

function setupTest() {
  const ask = { key: 'vest', moves: [{ kind: 'release' as const, holdID: 'hold' }] };
  const consent = { by: 'sage', untilMs: 10, signature: 'signed' };
  const sent: Array<FeatureCall['input']> = [];
  const asked: Array<unknown> = [];

  const signYes = (input: unknown) => {
    asked.push(input);

    return Promise.resolve(consent);
  };

  // a call whose contract wants a yes, and which pays for a signed one
  const callSigned = (input: FeatureCall['input']): Promise<FeatureAnswer> => {
    sent.push(input);

    if (!isRecord(input) || !Object.hasOwn(input, 'yes')) {
      return Promise.resolve({ kind: 'bad-input' });
    }

    return Promise.resolve({
      kind: 'answered',
      answer: input['yes'] === null ? { kind: 'needs-yes', ask } : { kind: 'done' },
    });
  };

  return { ask, consent, sent, asked, signYes, callSigned };
}

test('it signs what the call asks, and sends the same input with the yes', async () => {
  const ctx = setupTest();

  const answer = await callWithYes(ctx.callSigned, ctx.signYes, { itemID: 'vest' });

  expect(answer).toStrictEqual({ kind: 'answered', answer: { kind: 'done' } });
  expect(ctx.asked).toStrictEqual([ctx.ask]);

  expect(ctx.sent).toStrictEqual([
    { itemID: 'vest' },
    { itemID: 'vest', yes: null },
    { itemID: 'vest', yes: ctx.consent },
  ]);
});

test('it signs what a call asks at once, when the input already has an empty yes', async () => {
  const ctx = setupTest();

  const answer = await callWithYes(ctx.callSigned, ctx.signYes, { itemID: 'vest', yes: null });

  expect(answer).toStrictEqual({ kind: 'answered', answer: { kind: 'done' } });

  expect(ctx.sent).toStrictEqual([
    { itemID: 'vest', yes: null },
    { itemID: 'vest', yes: ctx.consent },
  ]);
});

test('it sends a call that takes no goods once, and signs nothing', async () => {
  const ctx = setupTest();

  const answer = await callWithYes(
    () => Promise.resolve({ kind: 'answered', answer: [] }),
    ctx.signYes,
    {},
  );

  expect(answer).toStrictEqual({ kind: 'answered', answer: [] });
  expect(ctx.asked).toStrictEqual([]);
});

test('it reports an input that the contract refuses with a yes as well', async () => {
  const ctx = setupTest();

  const answer = await callWithYes(() => Promise.resolve({ kind: 'bad-input' }), ctx.signYes, {
    wrong: true,
  });

  expect(answer).toStrictEqual({ kind: 'bad-input' });
  expect(ctx.asked).toStrictEqual([]);
});
