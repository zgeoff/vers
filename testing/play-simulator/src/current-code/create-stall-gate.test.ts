import { expect, onTestFinished, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import { sql } from 'kysely';
import { createStallGate } from './create-stall-gate';

async function setupTest() {
  const handle = await createTestDB();

  const gate = createStallGate();

  onTestFinished(async () => {
    gate.release();

    await handle[Symbol.asyncDispose]();
  });

  return { db: handle.db.withPlugin(gate.plugin), gate };
}

test('it stops the work at the last step it was given, until the release', async () => {
  const ctx = await setupTest();

  const reached: Array<string> = [];

  const runWork = async () => {
    await sql`select 1`.execute(ctx.db);

    reached.push('first');

    await sql`select 2`.execute(ctx.db);

    reached.push('second');
  };

  ctx.gate.arm(2, () => {
    reached.push('stalled');
  });

  const work = runWork();

  await waitFor(() => {
    expect(ctx.gate.isStalled()).toBeTrue();
  });

  const beforeRelease = [...reached];

  ctx.gate.release();

  await work;

  expect(beforeRelease).toStrictEqual(['first', 'stalled']);
  expect(reached).toStrictEqual(['first', 'stalled', 'second']);
});

test('it answers how many steps the work never reached', async () => {
  const ctx = await setupTest();

  ctx.gate.arm(5, () => {});

  await sql`select 1`.execute(ctx.db);
  await sql`select 2`.execute(ctx.db);

  expect(ctx.gate.disarm()).toBe(3);
  expect(ctx.gate.isStalled()).toBeFalse();
});
