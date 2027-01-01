import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from './create-world';
import type { Step } from './src/steps/step-schema';

async function setupTest() {
  const world = await createWorld({ seed: 5 });

  onTestFinished(() => world.stop());

  const play = async (steps: ReadonlyArray<Step>) => {
    const answers = [];

    for (const step of steps) {
      const answer = await world.run(step);

      answers.push(answer);
    }

    return answers;
  };

  return { world, play };
}

test('it takes the account to the phone, and tells the laptop what it lost', async () => {
  const ctx = await setupTest();

  await ctx.play([
    { kind: 'open-tab', device: 'laptop' },
    { kind: 'set-connection', device: 'laptop', to: 'off' },
    { kind: 'start-fight', device: 'laptop', place: 0 },
    { kind: 'pass-time', ms: 60_000 },
  ]);

  const signedIn = await ctx.world.run({ kind: 'sign-in', device: 'phone' });
  const rules = await ctx.world.rest();
  const seen = await ctx.world.read();

  expect(signedIn).toStrictEqual({ kind: 'signed-in' });
  expect(rules).toStrictEqual([]);
  expect(seen.devices.laptop.isSignedIn).toBeFalse();
  expect(seen.devices.phone.isSignedIn).toBeTrue();
  expect(seen.devices.laptop.told.map((notice) => notice.reason)).toStrictEqual(['taken-over']);
  expect(seen.devices.laptop.told[0]?.lost?.fights).toBePositive();
});

test('it breaks no rule when a player signs out and agrees to lose a fight', async () => {
  const ctx = await setupTest();

  const answers = await ctx.play([
    { kind: 'open-tab', device: 'laptop' },
    { kind: 'start-fight', device: 'laptop', place: 0 },
    { kind: 'sign-out', device: 'laptop' },
    { kind: 'start-fight', device: 'laptop', place: 0 },
    { kind: 'sign-in', device: 'laptop' },
    { kind: 'earn-pay', device: 'laptop' },
  ]);

  const rules = await ctx.world.rest();

  expect(answers).toStrictEqual([
    null,
    { kind: 'written' },
    { kind: 'signed-out' },
    { kind: 'refused', reason: 'signed-out' },
    { kind: 'signed-in' },
    { kind: 'paid' },
  ]);

  expect(rules).toStrictEqual([]);
});

test('it signs in to stay after a sign-out that got no answer', async () => {
  const ctx = await setupTest();

  const answers = await ctx.play([
    { kind: 'open-tab', device: 'laptop' },
    { kind: 'set-connection', device: 'laptop', to: 'off' },
    { kind: 'sign-out', device: 'laptop' },
    { kind: 'set-connection', device: 'laptop', to: 'on' },
    { kind: 'sign-in', device: 'laptop' },
    { kind: 'start-fight', device: 'laptop', place: 0 },
  ]);

  expect(answers).toStrictEqual([
    null,
    null,
    { kind: 'no-answer' },
    null,
    { kind: 'signed-in' },
    { kind: 'written' },
  ]);
});

test('it leaves the account with the phone while a laptop that the player left waits for pay', async () => {
  const ctx = await setupTest();

  const answers = await ctx.play([
    { kind: 'open-tab', device: 'laptop' },
    { kind: 'lose-reply' },
    { kind: 'sign-out', device: 'laptop' },
    { kind: 'sign-in', device: 'phone' },
    { kind: 'open-tab', device: 'phone' },
    { kind: 'set-connection', device: 'phone', to: 'off' },
    { kind: 'start-fight', device: 'phone', place: 0 },
    { kind: 'pass-time', ms: 60_000 },
    { kind: 'wait-for-pay', device: 'laptop' },
  ]);

  const rules = await ctx.world.rest();
  const seen = await ctx.world.read();

  expect(answers.at(-1)).toStrictEqual({ kind: 'signed-out' });
  expect(rules).toStrictEqual([]);
  expect(seen.devices.phone.told).toStrictEqual([]);
  expect(seen.player.rewards).not.toBeEmpty();
});

test('it plays the last fight on the phone after the laptop was refused a sign-in', async () => {
  const ctx = await setupTest();

  const answers = await ctx.play([
    { kind: 'open-tab', device: 'laptop' },
    { kind: 'lose-reply' },
    { kind: 'sign-out', device: 'laptop' },
    { kind: 'sign-in', device: 'phone' },
    { kind: 'open-tab', device: 'phone' },
    { kind: 'start-fight', device: 'phone', place: 0 },
    { kind: 'pass-time', ms: 60_000 },
    { kind: 'set-connection', device: 'laptop', to: 'off' },
    { kind: 'sign-in', device: 'laptop' },
    { kind: 'wait-for-pay', device: 'laptop' },
    { kind: 'earn-pay' },
  ]);

  const rules = await ctx.world.rest();
  const seen = await ctx.world.read();

  expect(answers.slice(-2)).toStrictEqual([{ kind: 'signed-out' }, { kind: 'paid' }]);
  expect(rules).toStrictEqual([]);
  expect(seen.devices.phone.told).toStrictEqual([]);
  expect(seen.devices.phone.isSignedIn).toBeTrue();
});

test('it counts a sign-in whose answer comes after other steps', async () => {
  const ctx = await setupTest();

  await ctx.play([
    { kind: 'delay-reply' },
    { kind: 'sign-in', device: 'phone' },
    { kind: 'pass-time', ms: 1 },
    { kind: 'pass-time', ms: 1 },
  ]);

  expect(ctx.world.effects()).toMatchObject({ 'sign-in': 1, 'delay-reply': 1 });
});

test('it changes the content each time, whatever rules files came between', async () => {
  const ctx = await setupTest();

  const answers = await ctx.play([
    { kind: 'ship-update', part: 'content' },
    { kind: 'ship-update', part: 'rules' },
    { kind: 'ship-update', part: 'rules' },
    { kind: 'ship-update', part: 'content' },
  ]);

  expect(answers).toStrictEqual(Array.from({ length: 4 }, () => ({ kind: 'shipped' })));
});

test('it refuses a sign-in with no connection, and one from a device that is signed in', async () => {
  const ctx = await setupTest();

  const answers = await ctx.play([
    { kind: 'sign-in', device: 'laptop' },
    { kind: 'set-connection', device: 'phone', to: 'off' },
    { kind: 'sign-in', device: 'phone' },
  ]);

  expect(answers).toStrictEqual([
    { kind: 'refused', reason: 'signed-in' },
    null,
    { kind: 'refused', reason: 'needs-connection' },
  ]);
});

test.each(['content', 'rules'] as const)(
  'it ships new %s during a fight, and still pays it',
  async (part) => {
    const ctx = await setupTest();

    const answers = await ctx.play([
      { kind: 'open-tab', device: 'laptop' },
      { kind: 'start-fight', device: 'laptop', place: 0 },
      { kind: 'ship-update', part },
      { kind: 'pass-time', ms: 60_000 },
      { kind: 'earn-pay', device: 'laptop' },
    ]);

    const rules = await ctx.world.rest();

    expect(answers).toStrictEqual([
      null,
      { kind: 'written' },
      { kind: 'shipped' },
      null,
      { kind: 'paid' },
    ]);

    expect(rules).toStrictEqual([]);
  },
);
