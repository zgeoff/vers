import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { createGearScenario } from '../test-utils/create-gear-scenario';

function setupTest() {
  const ctx = createGearScenario();
  const right = { itemID: 'sword', rightID: 'right-1' };
  const prepared = ctx.prepare(right);

  assert.ok(prepared.kind === 'ready');

  return { ...ctx, right, fact: prepared.fact };
}

test('it lands a choice that names a live right', () => {
  const ctx = setupTest();

  expect(ctx.send([ctx.writeWear(ctx.fact)])).toStrictEqual({ kind: 'landed' });
});

test('it never lands a choice that names a changed fact', () => {
  const ctx = setupTest();
  const stronger = { ...ctx.fact, lines: [{ stat: 'fight/damage', amount: 90_000 }] };
  const wear = ctx.writeWear(stronger);

  expect(ctx.send([wear], [ctx.right])).toStrictEqual({
    kind: 'never',
    fromID: wear.entry.id,
    reason: 'fact-lost',
  });
});

test('it never lands a choice whose right came back', () => {
  const ctx = setupTest();

  ctx.giveBack(ctx.right);

  const wear = ctx.writeWear(ctx.fact);

  expect(ctx.send([wear], [ctx.right])).toStrictEqual({
    kind: 'never',
    fromID: wear.entry.id,
    reason: 'fact-lost',
  });
});

test('it never lands a choice of an item that the avatar no longer owns', () => {
  const ctx = setupTest();

  ctx.items.delete('sword');

  const wear = ctx.writeWear(ctx.fact);

  expect(ctx.send([wear], [ctx.right])).toStrictEqual({
    kind: 'never',
    fromID: wear.entry.id,
    reason: 'fact-lost',
  });
});

test('it makes a lost right again from the ledger when the device sends it', () => {
  const ctx = setupTest();

  ctx.loseRights();

  const outcome = ctx.send([ctx.writeWear(ctx.fact)], [ctx.right]);

  expect({ outcome, gear: ctx.open().gear }).toStrictEqual({
    outcome: { kind: 'landed' },
    gear: [ctx.fact],
  });
});

test('it makes no lost right again for an entry that names a lost item too', () => {
  const ctx = setupTest();
  const vest = { itemID: 'vest', rightID: 'right-2' };
  const prepared = ctx.prepare(vest);

  assert.ok(prepared.kind === 'ready');

  const facts = [ctx.fact, prepared.fact].flatMap((fact) => ctx.writeWear(fact).entry.facts);

  const start = ctx.writeEntry({
    facts,
    kind: 'open-stage',
    role: 'opens',
    previousID: ctx.historyID,
  });

  ctx.loseRights();
  ctx.items.delete('vest');

  const outcome = ctx.send([start], [ctx.right, vest]);

  expect({ outcome, gear: ctx.open().gear }).toStrictEqual({
    outcome: { kind: 'never', fromID: start.entry.id, reason: 'fact-lost' },
    gear: [],
  });
});

test('it makes no lost right again for an entry that the account has no time for', () => {
  const ctx = setupTest();
  const facts = ctx.writeWear(ctx.fact).entry.facts;

  const start = ctx.writeEntry({
    facts,
    kind: 'open-stage',
    role: 'opens',
    previousID: ctx.historyID,
    playedMs: 60_042,
  });

  ctx.loseRights();

  ctx.limit.dayMs = 60_000;

  const outcome = ctx.send([start], [ctx.right]);

  expect({ outcome, gear: ctx.open().gear }).toStrictEqual({
    outcome: { kind: 'wait', reason: 'not-enough-time', retryAfterMs: 1000 },
    gear: [],
  });
});

test('it waits for a lost item while earlier play is unpaid, because its proof can bring it', () => {
  const ctx = setupTest();
  const start = ctx.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });

  ctx.items.delete('sword');

  expect(ctx.send([start, ctx.writeWear(ctx.fact)], [ctx.right])).toStrictEqual({
    kind: 'wait',
    reason: 'server-catching-up',
    retryAfterMs: 1000,
  });
});
