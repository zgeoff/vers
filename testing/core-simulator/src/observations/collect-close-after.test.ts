import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '../../create-world';
import { collectCloseAfter } from './collect-close-after';

async function setupTest() {
  const world = await createWorld({ seed: 3 });

  onTestFinished(() => world.stop());

  await world.run({ kind: 'open-tab', device: 'laptop' });
  await world.run({ kind: 'start-fight', device: 'laptop', place: 0 });

  const open = world.saves();

  await world.run({ kind: 'leave-fight', device: 'laptop' });

  const closed = world.saves();

  const entries = closed
    .flatMap((save) => save.write.links)
    .flatMap((link) => (link.kind === 'entry' ? [link.entry] : []));

  const openID = entries.find((entry) => entry.role === 'opens')?.id ?? 'no start';
  const closeID = entries.find((entry) => entry.role === 'closes')?.id ?? 'no end';

  return { open, closed, openID, closeID };
}

test('it finds the entry that ended a fight', async () => {
  const ctx = await setupTest();

  expect(collectCloseAfter(ctx.closed, ctx.openID)).toBe(ctx.closeID);
});

test('it finds no end of a fight that is still open', async () => {
  const ctx = await setupTest();

  expect(collectCloseAfter(ctx.open, ctx.openID)).toBeNull();
});

test('it passes over a fight that another device ended in between', () => {
  const entries = [
    { id: 'theirs', previousID: 'start', role: 'opens' },
    { id: 'ours', previousID: 'start', role: 'opens' },
    { id: 'their-end', previousID: 'theirs', role: 'closes' },
    { id: 'gear', previousID: 'ours', role: 'other' },
    { id: 'our-end', previousID: 'gear', role: 'closes' },
  ];

  const commits = entries.map((entry) => ({
    write: { links: [{ kind: 'entry' as const, entry }] },
  }));

  expect(collectCloseAfter(commits, 'ours')).toBe('our-end');
});

test('it never gives the end of another fight for a start it does not know', async () => {
  const ctx = await setupTest();

  expect(collectCloseAfter(ctx.closed, 'another-start')).toBeNull();
});
